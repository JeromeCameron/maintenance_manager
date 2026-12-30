"""Photos and files on work orders, issues, machines and invoices."""

from base64 import b64encode
from typing import Optional

from sqlalchemy import or_
from sqlalchemy.orm import defer
from sqlmodel import Session, select

from schema.models import Asset, Attachment, AttachmentRead, Invoice, Issue, User, WorkOrder

OWNERS = {"work_order_id": WorkOrder, "issue_id": Issue, "asset_id": Asset, "invoice_id": Invoice}


def owner_exists(session: Session, field: str, value: int | str) -> bool:
    return session.get(OWNERS[field], value) is not None


def _read(session: Session, *where) -> list[AttachmentRead]:
    rows = session.exec(
        select(Attachment, User.firstname, User.lastname)
        .join(User, User.id == Attachment.uploaded_by, isouter=True)
        .where(*where)
        .options(defer(Attachment.data))
        .order_by(Attachment.uploaded_at.desc(), Attachment.id.desc())
    ).all()
    return [
        AttachmentRead(
            **a.model_dump(exclude={"data", "thumbnail"}),
            uploaded_by_name=f"{first} {last}" if first else None,
            thumbnail=f"data:image/jpeg;base64,{b64encode(a.thumbnail).decode()}" if a.thumbnail else None,
        )
        for a, first, last in rows
    ]


def list_attachments(session: Session, field: str, value: int | str) -> list[AttachmentRead]:
    """A record's files, newest first. A work order's include those on its issues and invoices."""
    where = getattr(Attachment, field) == value
    if field == "work_order_id":
        where = or_(
            where,
            Attachment.issue_id.in_(select(Issue.id).where(Issue.work_order_id == value)),
            Attachment.invoice_id.in_(select(Invoice.id).where(Invoice.work_order_id == value)),
        )
    return _read(session, where)


def get_attachment(session: Session, attachment_id: int) -> Optional[AttachmentRead]:
    """Everything about it but the file itself."""
    found = _read(session, Attachment.id == attachment_id)
    return found[0] if found else None


def get_data(session: Session, attachment_id: int) -> Optional[bytes]:
    return session.exec(select(Attachment.data).where(Attachment.id == attachment_id)).first()


def add_attachment(session: Session, attachment: Attachment) -> AttachmentRead:
    session.add(attachment)
    session.flush()
    attachment_id = attachment.id
    session.commit()
    return get_attachment(session, attachment_id)


def delete_attachment(session: Session, attachment_id: int) -> bool:
    attachment = session.exec(
        select(Attachment).where(Attachment.id == attachment_id).options(defer(Attachment.data))
    ).first()
    if attachment is None:
        return False
    session.delete(attachment)
    session.commit()
    return True


def work_orders_with_invoice_file(session: Session) -> list[int]:
    """Work orders that have an invoice with a file on it."""
    return list(session.exec(
        select(Invoice.work_order_id)
        .join(Attachment, Attachment.invoice_id == Invoice.id)
        .where(Invoice.work_order_id.is_not(None))
        .distinct()
    ).all())

from typing import Optional
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlmodel import Session

import crud.attachments as attachments
from auth.dependencies import get_current_user
from schema.database import get_session
from schema.models import Attachment, AttachmentRead, User, UserRole
from utils.attachment_files import MAX_BYTES, FileRefused, inspect_file

router = APIRouter(prefix="/api/attachments", tags=["Attachments"])

# These are plain functions, not async ones, so a big file doesn't hold up everyone else's requests.


def _owner(**ids) -> tuple[str, int | str]:
    """The one record named in the request."""
    given = [(field, value) for field, value in ids.items() if value is not None]
    if len(given) != 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Name one work order, issue, machine or invoice.",
        )
    return given[0]


@router.get("", status_code=status.HTTP_200_OK, response_model=list[AttachmentRead])
def list_attachments(
    work_order_id: Optional[int] = None,
    issue_id: Optional[int] = None,
    asset_id: Optional[str] = None,
    invoice_id: Optional[int] = None,
    session: Session = Depends(get_session),
):
    field, value = _owner(work_order_id=work_order_id, issue_id=issue_id, asset_id=asset_id, invoice_id=invoice_id)
    return attachments.list_attachments(session, field, value)


@router.get("/invoiced-work-orders", status_code=status.HTTP_200_OK, response_model=list[int])
def invoiced_work_orders(session: Session = Depends(get_session)):
    return attachments.work_orders_with_invoice_file(session)


@router.get("/{attachment_id}/file", status_code=status.HTTP_200_OK)
def get_file(attachment_id: int, session: Session = Depends(get_session)):
    found = attachments.get_attachment(session, attachment_id)
    data = attachments.get_data(session, attachment_id) if found else None
    if data is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    return Response(
        content=data,
        media_type=found.content_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(found.file_name, safe='')}",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )


@router.post("", status_code=status.HTTP_201_CREATED, response_model=AttachmentRead)
def add_attachment(
    file: UploadFile = File(),
    work_order_id: Optional[int] = Form(default=None),
    issue_id: Optional[int] = Form(default=None),
    asset_id: Optional[str] = Form(default=None),
    invoice_id: Optional[int] = Form(default=None),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    field, value = _owner(work_order_id=work_order_id, issue_id=issue_id, asset_id=asset_id, invoice_id=invoice_id)
    if not attachments.owner_exists(session, field, value):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="That record no longer exists.")
    try:
        data = file.file.read(MAX_BYTES + 1)
        name, content_type, thumbnail = inspect_file(file.filename, data)
    except FileRefused as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e))
    return attachments.add_attachment(session, Attachment(
        file_name=name, content_type=content_type, size=len(data), data=data, thumbnail=thumbnail,
        uploaded_by=current_user.id, **{field: value},
    ))


@router.delete("/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_attachment(
    attachment_id: int,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    found = attachments.get_attachment(session, attachment_id)
    if found is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="File not found")
    if current_user.role != UserRole.admin and found.uploaded_by != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the person who added this file or an admin can delete it.",
        )
    attachments.delete_attachment(session, attachment_id)

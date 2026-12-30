import io
import zipfile

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import event
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

import crud.asset as asset_crud
import crud.issues as issue_crud
import crud.workOrders as wo_crud
import utils.cache as cache
from auth.security import create_access_token
from main import app
from schema.database import get_session
from schema.models import (
    ActivityLog, Asset, AssetCategory, Attachment, Invoice, InvoiceType, Issue, IssueSeverity, User, UserRole, WorkOrder,
)
from utils.attachment_files import MAX_BYTES, FileRefused, clean_name, inspect_file

PDF = b"%PDF-1.4 test"


def photo(fmt="JPEG", size=(900, 600), mode="RGB", **save) -> bytes:
    out = io.BytesIO()
    Image.new(mode, size, "red").save(out, fmt, **save)
    return out.getvalue()


def office(folder: str) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        z.writestr("[Content_Types].xml", "<x/>")
        z.writestr(f"{folder}/document.xml", "<x/>")
    return out.getvalue()


class TestInspectFile:
    @pytest.mark.parametrize("name, data, content_type", [
        ("a.jpg", photo(), "image/jpeg"), ("a.PNG", photo("PNG"), "image/png"), ("a.webp", photo("WEBP"), "image/webp"),
        ("a.pdf", PDF, "application/pdf"),
        ("a.docx", office("word"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("a.xlsx", office("xl"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        ("a.xls", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1rest", "application/vnd.ms-excel"),
    ])
    def test_kept(self, name, data, content_type):
        got_name, got_type, thumbnail = inspect_file(name, data)
        assert (got_name, got_type) == (name, content_type)
        assert (thumbnail is not None) == content_type.startswith("image/")

    @pytest.mark.parametrize("name, data", [
        ("page.html", b"<script>alert(1)</script>"), ("photo.jpg", b"<svg onload=alert(1)>"), ("app.exe", b"MZ\x90"),
        ("a.zip", office("word")), ("sheet.xlsx", office("word")), ("empty.pdf", b""), ("half.jpg", photo()[:300]),
        ("a.gif", photo("GIF")),
    ])
    def test_refused(self, name, data):
        with pytest.raises(FileRefused):
            inspect_file(name, data)

    def test_too_big(self):
        with pytest.raises(FileRefused, match="20 MB"):
            inspect_file("a.pdf", PDF.ljust(MAX_BYTES + 1))

    def test_thumbnail_is_small_and_the_right_way_up(self):
        exif = Image.Exif()
        exif[0x0112] = 6  # held sideways
        thumbnail = Image.open(io.BytesIO(inspect_file("a.jpg", photo(size=(1200, 800), exif=exif))[2]))
        assert max(thumbnail.size) == 320 and thumbnail.height > thumbnail.width

    def test_see_through_png(self):
        assert inspect_file("a.png", photo("PNG", mode="RGBA"))[2]

    def test_names(self):
        assert clean_name("C:\\pics\\..\\oil leak.jpg") == "oil leak.jpg"
        assert clean_name("../../etc/passwd") == "passwd"
        assert clean_name('a"\r\nX: y.pdf') == 'a"X: y.pdf'
        assert clean_name(None) == "file"
        assert len(clean_name("a" * 300 + ".pdf")) == 120 and clean_name("a" * 300 + ".pdf").endswith(".pdf")
        assert inspect_file("scan", PDF)[0] == "scan.pdf"


@pytest.fixture
def people(session: Session) -> dict[str, User]:
    out = {}
    for name, role in (("admin", "admin"), ("ana", "user"), ("ben", "user"), ("mod", "moderator")):
        out[name] = User(username=name, firstname=name.title(), lastname="Test", role=UserRole(role),
                         email=f"{name}@example.test", password="not-a-real-hash")
        session.add(out[name])
    session.commit()
    return out


@pytest.fixture
def wo(session: Session) -> int:
    session.add(Asset(asset_id="B-1", manufacturer="Test", category=AssetCategory.baler))
    session.commit()
    return wo_crud.add_work_order(session, WorkOrder(priority="High", typ="corrective", asset_id="B-1")).work_order_id


@pytest.fixture
def api(session, people):
    cache._store.clear()
    app.dependency_overrides[get_session] = lambda: session
    client = TestClient(app)
    ids = {name: user.id for name, user in people.items()}

    def call(who, method, path="", **kw):
        headers = {"Authorization": f"Bearer {create_access_token({'sub': str(ids[who])})}"} if who else {}
        return client.request(method, f"/api/attachments{path}", headers=headers, **kw)

    yield call
    app.dependency_overrides.clear()
    cache._store.clear()


def add(api, who="ana", name="leak.jpg", data=None, **owner):
    return api(who, "POST", data=owner, files={"file": (name, data or photo(), "text/html")})


class TestApi:
    def test_add_list_open_delete(self, api, wo):
        added = add(api, work_order_id=wo)
        assert added.status_code == 201
        body = added.json()
        assert (body["file_name"], body["content_type"], body["uploaded_by_name"]) == ("leak.jpg", "image/jpeg", "Ana Test")
        assert body["thumbnail"].startswith("data:image/jpeg;base64,") and "data" not in body
        assert [f["id"] for f in api("mod", "GET", f"?work_order_id={wo}").json()] == [body["id"]]
        opened = api("mod", "GET", f"/{body['id']}/file")
        assert opened.content == photo()
        assert opened.headers["content-type"] == "image/jpeg"  # not the type the browser claimed
        assert opened.headers["x-content-type-options"] == "nosniff"
        assert api("ana", "DELETE", f"/{body['id']}").status_code == 204
        assert api("ana", "GET", f"/{body['id']}/file").status_code == 404

    def test_file_names_are_safe_in_the_header(self, api, wo):
        added = add(api, name="café 1.pdf", data=PDF, work_order_id=wo).json()
        assert api("ana", "GET", f"/{added['id']}/file").headers["content-disposition"] == "inline; filename*=UTF-8''caf%C3%A9%201.pdf"

    def test_who_can_do_what(self, api, wo):
        file_id = add(api, work_order_id=wo).json()["id"]
        assert add(api, "mod", work_order_id=wo).status_code == 403
        assert api("mod", "DELETE", f"/{file_id}").status_code == 403
        assert api("ben", "DELETE", f"/{file_id}").status_code == 403
        assert api("admin", "DELETE", f"/{file_id}").status_code == 204

    def test_signed_out_people_see_nothing(self, api, wo):
        file_id = add(api, work_order_id=wo).json()["id"]
        for method, path in (("GET", f"?work_order_id={wo}"), ("GET", f"/{file_id}/file"), ("DELETE", f"/{file_id}"), ("GET", "/invoiced-work-orders")):
            assert api(None, method, path).status_code == 401
        assert add(api, None, work_order_id=wo).status_code == 401

    def test_needs_exactly_one_record_that_exists(self, api, wo):
        assert add(api).status_code == 422
        assert add(api, work_order_id=wo, asset_id="B-1").status_code == 422
        assert add(api, work_order_id=9).status_code == 404
        assert api("ana", "GET").status_code == 422

    def test_refused_file_says_why_and_keeps_nothing(self, api, session, wo):
        refused = add(api, name="page.html", data=b"<script>", work_order_id=wo)
        assert refused.status_code == 422 and "page.html can't be added" in refused.json()["detail"]
        assert session.exec(select(Attachment.id)).all() == []

    def test_every_kind_of_record(self, api, session, wo, people):
        issue = Issue(asset_id="B-1", description="Leak", severity=IssueSeverity.high, work_order_id=wo)
        invoice = Invoice(invoice_no="1", subtotal=5, invoice_type=list(InvoiceType)[0], work_order_id=wo)
        session.add(issue)
        session.add(invoice)
        session.commit()
        owners = [{"work_order_id": wo}, {"issue_id": issue.id}, {"asset_id": "B-1"}]
        ids = [add(api, **o).json()["id"] for o in owners]
        assert api("ana", "GET", "/invoiced-work-orders").json() == []
        owners.append({"invoice_id": invoice.id})
        ids.append(add(api, name="inv.pdf", data=PDF, invoice_id=invoice.id).json()["id"])
        assert api("ana", "GET", "/invoiced-work-orders").json() == [wo]
        for owner, file_id in list(zip(owners, ids))[1:]:
            (field, value), = owner.items()
            assert [f["id"] for f in api("ana", "GET", f"?{field}={value}").json()] == [file_id]
        # The work order also shows its issue's and invoice's, but not the machine's
        assert {f["id"] for f in api("ana", "GET", f"?work_order_id={wo}").json()} == {ids[0], ids[1], ids[3]}

    def test_change_log_has_who_but_not_the_file(self, api, session, wo):
        file_id = add(api, work_order_id=wo).json()["id"]
        api("admin", "DELETE", f"/{file_id}")
        logs = session.exec(select(ActivityLog).where(ActivityLog.entity_type == "Attachment")).all()
        assert [(log.action.value, log.actor_username, log.changes) for log in logs] == [("create", "ana", None), ("delete", "admin", None)]

    def test_listing_never_loads_the_files(self, api, session, wo):
        add(api, work_order_id=wo)
        session.expunge_all()
        statements = []
        engine = session.get_bind()
        listen = lambda *a: statements.append(a[2])  # noqa: E731
        event.listen(engine, "before_cursor_execute", listen)
        api("ana", "GET", f"?work_order_id={wo}")
        event.remove(engine, "before_cursor_execute", listen)
        listing = [s for s in statements if "FROM attachment" in s]
        assert listing and not any("attachment.data" in s for s in listing)


def test_invoices_of_a_work_order(api, session, wo, people):
    other = wo_crud.add_work_order(session, WorkOrder(priority="High", typ="corrective")).work_order_id
    for no, on in (("A", wo), ("B", other), ("C", None), ("D", wo)):
        session.add(Invoice(invoice_no=no, subtotal=5, invoice_type=list(InvoiceType)[0], work_order_id=on))
    session.commit()
    client = TestClient(app)
    assert client.get(f"/api/invoices/work-order/{wo}").status_code == 401
    headers = {"Authorization": f"Bearer {create_access_token({'sub': str(people['mod'].id)})}"}
    found = client.get(f"/api/invoices/work-order/{wo}", headers=headers)
    assert [i["invoice_no"] for i in found.json()] == ["A", "D"]


class TestDeletingTheRecord:
    @pytest.fixture(autouse=True)
    def enforce_links(self, session):
        """SQLite only follows ON DELETE rules when asked to; PostgreSQL always does."""
        raw = session.get_bind().raw_connection()
        raw.execute("PRAGMA foreign_keys=ON")
        raw.close()

    def test_files_go_with_it(self, session):
        session.add(Asset(asset_id="B-1", manufacturer="Test", category=AssetCategory.baler))
        session.commit()
        wo_id = wo_crud.add_work_order(session, WorkOrder(priority="High", typ="corrective")).work_order_id
        issue = issue_crud.add_issue(session, Issue(description="Leak", severity=IssueSeverity.high))
        for owner in ({"work_order_id": wo_id}, {"issue_id": issue.id}, {"asset_id": "B-1"}):
            session.add(Attachment(file_name="a", content_type="application/pdf", size=1, data=b"x", **owner))
        session.commit()
        assert wo_crud.delete_work_order(session, wo_id)
        assert issue_crud.delete_issue(session, issue.id)
        assert asset_crud.delete_asset(session, "B-1")
        assert session.exec(select(Attachment.id)).all() == []

    def test_a_file_needs_exactly_one_record(self, session):
        session.add(Attachment(file_name="a", content_type="application/pdf", size=1, data=b"x"))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

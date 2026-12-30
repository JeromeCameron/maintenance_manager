from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

import crud.tasks as task_crud
import crud.workOrders as wo_crud
import utils.cache as cache
from auth.security import create_access_token
from main import app
from schema.database import get_session
from schema.models import Task, TaskPriority, TaskStatus, User, UserRole, WorkOrder, WorkOrderStatus


def add_user(session: Session, name: str, role: UserRole = UserRole.user, active: bool = True) -> User:
    user = User(
        username=name, firstname=name.title(), lastname="Test", role=role,
        email=f"{name}@example.test", password="not-a-real-hash", active=active,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


@pytest.fixture
def admin(session: Session) -> User:
    return add_user(session, "admin", UserRole.admin)


@pytest.fixture
def ana(session: Session) -> User:
    return add_user(session, "ana")


@pytest.fixture
def ben(session: Session) -> User:
    return add_user(session, "ben")


@pytest.fixture
def wo(session: Session) -> WorkOrder:
    return wo_crud.add_work_order(session, WorkOrder(
        priority="High", typ="corrective", asset_id="B-1", description="Fix the oil leak\nBring seals",
        expected_date=date(2026, 3, 1),
    ))


def assignment(session: Session, wo: WorkOrder) -> Task | None:
    return session.exec(
        select(Task).where(Task.work_order_id == wo.work_order_id, Task.is_wo_assignment)
    ).first()


def save(session: Session, wo: WorkOrder, **fields) -> None:
    wo_crud.update_work_order(
        session, wo.work_order_id, WorkOrder(priority=wo.priority, typ=wo.typ, **fields)
    )


class TestAssigning:
    def test_assign_makes_a_task_from_the_work_order(self, session, wo, admin, ana):
        wo_crud.assign_work_order(session, wo.work_order_id, ana.id, admin.id)
        task = assignment(session, wo)
        assert (task.title, task.assigned_to, task.user_id) == ("Fix the oil leak", ana.id, admin.id)
        assert (task.due_date, task.priority, task.asset_id) == (date(2026, 3, 1), TaskPriority.high, "B-1")
        assert [t.id for t in task_crud.get_tasks_for_user(session, ana.id)] == [task.id]
        assert wo_crud.with_assignees(session, [wo])[0].assigned_to == ana.id

    def test_reassign_moves_the_same_task(self, session, wo, admin, ana, ben):
        wo_crud.assign_work_order(session, wo.work_order_id, ana.id, admin.id)
        first = assignment(session, wo).id
        wo_crud.assign_work_order(session, wo.work_order_id, ben.id, admin.id)
        assert assignment(session, wo).id == first
        assert task_crud.get_tasks_for_user(session, ana.id) == []
        assert len(task_crud.get_tasks_for_user(session, ben.id)) == 1

    def test_unassign_removes_only_the_assignment(self, session, wo, admin, ana):
        follow_up = task_crud.add_task(session, Task(title="Order seals", work_order_id=wo.work_order_id))
        wo_crud.assign_work_order(session, wo.work_order_id, ana.id, admin.id)
        wo_crud.unassign_work_order(session, wo.work_order_id)
        assert assignment(session, wo) is None
        assert task_crud.get_task(session, follow_up.id) is not None
        assert wo_crud.with_assignees(session, [wo])[0].assigned_to is None

    def test_a_linked_follow_up_is_not_an_assignment(self, session, wo, ana):
        task_crud.add_task(session, Task(title="Order seals", work_order_id=wo.work_order_id, assigned_to=ana.id))
        assert wo_crud.with_assignees(session, [wo])[0].assigned_to is None

    def test_only_one_assignment_per_work_order(self, session, wo, ana):
        for _ in range(2):
            session.add(Task(title="x", work_order_id=wo.work_order_id, assigned_to=ana.id, is_wo_assignment=True))
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

    def test_cannot_assign_someone_who_could_not_do_it(self, session, wo, admin):
        gone = add_user(session, "gone", active=False)
        viewer = add_user(session, "viewer", UserRole.moderator)
        for user_id in (gone.id, viewer.id, 999):
            with pytest.raises(wo_crud.AssignmentError):
                wo_crud.assign_work_order(session, wo.work_order_id, user_id, admin.id)

    def test_finished_work_order_keeps_its_assignee(self, session, wo, admin, ana, ben):
        wo_crud.assign_work_order(session, wo.work_order_id, ana.id, admin.id)
        save(session, wo, status=WorkOrderStatus.completed)
        with pytest.raises(wo_crud.AssignmentError):
            wo_crud.assign_work_order(session, wo.work_order_id, ben.id, admin.id)
        with pytest.raises(wo_crud.AssignmentError):
            wo_crud.unassign_work_order(session, wo.work_order_id)


class TestTaskFollowsWorkOrder:
    @pytest.fixture(autouse=True)
    def assigned(self, session, wo, admin, ana):
        wo_crud.assign_work_order(session, wo.work_order_id, ana.id, admin.id)

    @pytest.mark.parametrize("wo_status, task_status", [
        ("requested", "not_started"), ("scheduled", "not_started"), ("in_progress", "in_progress"),
        ("awaiting_parts", "on_hold"), ("awaiting_po", "on_hold"), ("on_hold", "on_hold"),
        ("completed", "completed"), ("closed", "completed"), ("cancelled", "archived"),
    ])
    def test_status(self, session, wo, wo_status, task_status):
        save(session, wo, status=WorkOrderStatus(wo_status))
        assert assignment(session, wo).status == TaskStatus(task_status)

    def test_completed_date_comes_from_the_work_order(self, session, wo):
        save(session, wo, status=WorkOrderStatus.completed, date_completed=date(2026, 2, 20))
        assert assignment(session, wo).completed_at.date() == date(2026, 2, 20)

    def test_reopening_reopens_the_task(self, session, wo):
        save(session, wo, status=WorkOrderStatus.completed)
        save(session, wo, status=WorkOrderStatus.in_progress)
        task = assignment(session, wo)
        assert (task.status, task.completed_at) == (TaskStatus.in_progress, None)

    def test_details_follow(self, session, wo):
        save(session, wo, description="Replace the pump", expected_date=date(2026, 4, 1))
        task = assignment(session, wo)
        assert (task.title, task.due_date) == ("Replace the pump", date(2026, 4, 1))

    def test_deleting_the_work_order(self, session, wo):
        follow_up = task_crud.add_task(session, Task(title="Order seals", work_order_id=wo.work_order_id))
        wo_id = wo.work_order_id
        assert wo_crud.delete_work_order(session, wo_id) is True
        assert session.exec(select(Task).where(Task.is_wo_assignment)).all() == []
        assert task_crud.get_task(session, follow_up.id).work_order_id is None

    @pytest.mark.parametrize("change", [
        {"status": TaskStatus.completed}, {"assigned_to": None}, {"work_order_id": None}, {"title": "Other"},
    ])
    def test_task_cannot_disagree(self, session, wo, change):
        task = assignment(session, wo)
        with pytest.raises(task_crud.ManagedByWorkOrder):
            task_crud.update_task(session, task.id, Task(**{"title": task.title, **change}))

    def test_task_notes_can_be_edited(self, session, wo):
        task = assignment(session, wo)
        body = Task(**{**task.model_dump(), "due_date": "2026-03-01", "description": "Seals are in the van"})
        assert task_crud.update_task(session, task.id, body).description == "Seals are in the van"

    def test_task_cannot_be_deleted(self, session, wo):
        with pytest.raises(task_crud.ManagedByWorkOrder):
            task_crud.delete_task(session, assignment(session, wo).id)


class TestApi:
    @pytest.fixture
    def client(self, session):
        cache._store.clear()
        app.dependency_overrides[get_session] = lambda: session
        yield TestClient(app)  # no "with", so the background jobs don't start
        app.dependency_overrides.clear()
        cache._store.clear()

    @staticmethod
    def headers(user: User) -> dict:
        return {"Authorization": f"Bearer {create_access_token({'sub': str(user.id)})}"}

    def test_admin_assigns_reassigns_and_unassigns(self, client, session, wo, admin, ana, ben):
        url, h = f"/api/work-orders/{wo.work_order_id}/assignee", self.headers(admin)
        listed = lambda: client.get("/api/work-orders", headers=h).json()[0]["assigned_to"]  # noqa: E731
        assert listed() is None
        assert client.put(url, json={"user_id": ana.id}, headers=h).json()["assigned_to"] == ana.id
        assert listed() == ana.id  # the cached list was refreshed
        assert client.put(url, json={"user_id": ben.id}, headers=h).json()["assigned_to"] == ben.id
        assert client.delete(url, headers=h).json()["assigned_to"] is None
        assert listed() is None

    @pytest.mark.parametrize("role", [UserRole.user, UserRole.moderator])
    def test_only_admins_can_assign(self, client, session, wo, ana, role):
        url, h = f"/api/work-orders/{wo.work_order_id}/assignee", self.headers(add_user(session, "other", role))
        assert client.put(url, json={"user_id": ana.id}, headers=h).status_code == 403
        assert client.delete(url, headers=h).status_code == 403
        assert assignment(session, wo) is None

    def test_assignee_finishes_it_through_the_work_order(self, client, session, wo, admin, ana):
        wo_crud.assign_work_order(session, wo.work_order_id, ana.id, admin.id)
        h = self.headers(ana)
        task = client.get("/api/tasks", headers=h).json()[0]
        assert task["work_order_id"] == wo.work_order_id
        refused = client.put(f"/api/tasks/{task['id']}", json={"title": task["title"], "status": "completed"}, headers=h)
        assert refused.status_code == 409
        done = client.put(f"/api/work-orders/{wo.work_order_id}", headers=h,
                          json={"priority": "High", "typ": "corrective", "status": "completed"})
        assert (done.status_code, done.json()["assigned_to"]) == (200, ana.id)
        assert client.get("/api/tasks", headers=h).json()[0]["status"] == "completed"

    def test_a_task_cannot_claim_to_be_an_assignment(self, client, session, wo, admin):
        body = {"title": "x", "work_order_id": wo.work_order_id, "is_wo_assignment": True}
        assert client.post("/api/tasks", json=body, headers=self.headers(admin)).json()["is_wo_assignment"] is False

    def test_missing_work_order(self, client, admin, ana):
        r = client.put("/api/work-orders/9/assignee", json={"user_id": ana.id}, headers=self.headers(admin))
        assert r.status_code == 404

    def test_auto_pm_settings(self, client, admin, ana):
        url = "/api/maintenance/auto-work-orders"
        assert client.get(url, headers=self.headers(ana)).json()["enabled"] is False
        body = {"enabled": True, "notice_days": 5}
        assert client.put(url, json=body, headers=self.headers(ana)).status_code == 403
        saved = client.put(url, json=body, headers=self.headers(admin)).json()
        assert (saved["enabled"], saved["notice_days"]) == (True, 5)
        assert client.put(url, json={"enabled": True, "notice_days": -1}, headers=self.headers(admin)).status_code == 422

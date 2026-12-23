import io

from fastapi import APIRouter, Depends, status
from fastapi.responses import HTMLResponse, StreamingResponse
from sqlmodel import Session

from auth.dependencies import get_current_user
from crud.report_builder import get_report_builder_metadata, run_custom_report
from schema.database import get_session
from schema.models import User
from schema.report_builder_schemas import CustomReportRequest, CustomReportResponse, ReportBuilderMetadata
from utils.weekly_deck import generate_weekly_deck
from utils.weekly_report import generate_weekly_report
from utils.weekly_report_html import generate_weekly_report_html

router = APIRouter(prefix="/api/reports", tags=["reports"])


@router.get("/weekly", status_code=status.HTTP_200_OK)
def download_weekly_report(
    session: Session = Depends(get_session),
    _=Depends(get_current_user),
):
    pdf_bytes = generate_weekly_report(session)
    filename = f"weekly_maintenance_report.pdf"
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/weekly-deck", status_code=status.HTTP_200_OK)
def download_weekly_deck(
    session: Session = Depends(get_session),
    _=Depends(get_current_user),
):
    """The weekly PowerPoint, for the last full Sunday to Saturday week."""
    content, week_end = generate_weekly_deck(session)
    filename = f"weekly-maintenance-update-{week_end.isoformat()}.pptx"
    return StreamingResponse(
        io.BytesIO(content),
        media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/weekly-html", response_class=HTMLResponse)
def view_weekly_report(
    session: Session = Depends(get_session),
    _=Depends(get_current_user),
):
    html = generate_weekly_report_html(session)
    return HTMLResponse(content=html)


@router.get("/custom/metadata", response_model=ReportBuilderMetadata)
def get_custom_report_metadata(
    current_user: User = Depends(get_current_user),
):
    return get_report_builder_metadata(current_user)


@router.post("/custom", response_model=CustomReportResponse)
def run_custom_report_endpoint(
    req: CustomReportRequest,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    return run_custom_report(session, req, current_user)

from collections.abc import Callable
from datetime import date
from typing import Optional, Sequence

from sqlmodel import Session, select

from schema.models import Asset, AssetModel, AssetScores, AssetShiftHistory, Location
from utils.utils import clean_update_payload


def get_assets(session: Session) -> Sequence[Asset]:
    statement = select(Asset)
    results = session.exec(statement).all()
    return results


def get_assets_by_location(session: Session, location_id: int) -> Sequence[Asset]:
    return session.exec(select(Asset).where(Asset.location_id == location_id)).all()


def get_asset(session: Session, asset_id: str) -> Optional[Asset]:
    asset = session.get(Asset, asset_id)
    return asset


def add_asset(session: Session, asset: Asset) -> Asset:
    session.add(asset)
    session.commit()
    session.refresh(asset)
    return asset


def update_asset(session: Session, asset_id: str, data: Asset) -> Optional[Asset]:
    db_asset: Optional[Asset] = session.get(Asset, asset_id)

    if db_asset is None:
        return None

    asset = clean_update_payload(data.model_dump(exclude_unset=True))
    for key, value in asset.items():
        setattr(db_asset, key, value)

    session.add(db_asset)
    session.commit()
    session.refresh(db_asset)
    return db_asset


def delete_asset(session: Session, asset_id: str) -> bool:
    asset = session.get(Asset, asset_id)
    if asset is None:
        return False
    session.delete(asset)
    session.commit()
    return True


# ------------------------------------------------------------------
# Asset Shift History


def get_shift_history(session: Session, asset_id: str) -> Sequence[AssetShiftHistory]:
    return session.exec(
        select(AssetShiftHistory)
        .where(AssetShiftHistory.asset_id == asset_id)
        .order_by(AssetShiftHistory.effective_from)
    ).all()


def daily_hours_lookup(session: Session, asset_id: str) -> Callable[[date], int]:
    """Return a function giving the asset's scheduled hours on a work day: from its
    shift history where there is one, otherwise from its site's shift pattern."""
    history = sorted(
        get_shift_history(session, asset_id), key=lambda h: h.effective_from, reverse=True
    )
    fallback_hours = 8
    asset = session.get(Asset, asset_id)
    if asset and asset.location_id:
        location = session.get(Location, asset.location_id)
        if location and location.shift_depot:
            fallback_hours = 16

    def hours_on(d: date) -> int:
        for entry in history:
            if entry.effective_from <= d:
                return entry.daily_hours
        return fallback_hours

    return hours_on


def add_shift_history(session: Session, entry: AssetShiftHistory) -> AssetShiftHistory:
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return entry


def update_shift_history(session: Session, entry_id: int, data: AssetShiftHistory) -> Optional[AssetShiftHistory]:
    entry = session.get(AssetShiftHistory, entry_id)
    if entry is None:
        return None
    for key, value in clean_update_payload(data.model_dump(exclude_unset=True)).items():
        setattr(entry, key, value)
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return entry


def delete_shift_history(session: Session, entry_id: int) -> bool:
    entry = session.get(AssetShiftHistory, entry_id)
    if entry is None:
        return False
    session.delete(entry)
    session.commit()
    return True


# ------------------------------------------------------------------
# Asset Model


def get_asset_models(session: Session) -> Sequence[AssetModel]:
    return session.exec(select(AssetModel)).all()


def get_asset_model(session: Session, model_no: str) -> Optional[AssetModel]:
    return session.get(AssetModel, model_no)


def add_asset_model(session: Session, asset_model: AssetModel) -> AssetModel:
    session.add(asset_model)
    session.commit()
    session.refresh(asset_model)
    return asset_model


def update_asset_model(
    session: Session, model_no: str, data: AssetModel
) -> Optional[AssetModel]:
    db_model: Optional[AssetModel] = session.get(AssetModel, model_no)
    if db_model is None:
        return None
    for key, value in clean_update_payload(data.model_dump(exclude_unset=True)).items():
        setattr(db_model, key, value)
    session.add(db_model)
    session.commit()
    session.refresh(db_model)
    return db_model


def delete_asset_model(session: Session, model_no: str) -> bool:
    asset_model = session.get(AssetModel, model_no)
    if asset_model is None:
        return False
    session.delete(asset_model)
    session.commit()
    return True


# ------------------------------------------------------------------
# Asset Scores


def get_asset_scores(session: Session) -> Sequence[AssetScores]:
    return session.exec(select(AssetScores)).all()


def get_asset_score(session: Session, score_id: int) -> Optional[AssetScores]:
    return session.get(AssetScores, score_id)


def get_asset_score_by_asset(session: Session, asset_id: str) -> Optional[AssetScores]:
    return session.exec(select(AssetScores).where(AssetScores.asset_id == asset_id)).first()


def add_asset_score(session: Session, asset_score: AssetScores) -> AssetScores:
    session.add(asset_score)
    session.commit()
    session.refresh(asset_score)
    return asset_score


def update_asset_score(
    session: Session, score_id: int, data: AssetScores
) -> Optional[AssetScores]:
    db_score: Optional[AssetScores] = session.get(AssetScores, score_id)
    if db_score is None:
        return None
    for key, value in clean_update_payload(data.model_dump(exclude_unset=True)).items():
        setattr(db_score, key, value)
    session.add(db_score)
    session.commit()
    session.refresh(db_score)
    return db_score


def delete_asset_score(session: Session, score_id: int) -> bool:
    score = session.get(AssetScores, score_id)
    if score is None:
        return False
    session.delete(score)
    session.commit()
    return True


if __name__ == "__main__":
    raise NotImplementedError("This functionality is not implemented.")

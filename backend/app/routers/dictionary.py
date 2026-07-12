"""ピンイン辞書（ユーザー辞書）の管理（仕様3.5・14.6）。"""

import sqlite3
import uuid

from fastapi import APIRouter, Depends, HTTPException

from ..db import get_db
from ..schemas import DictionaryEntryIn

router = APIRouter(prefix="/pinyin-dictionary", tags=["pinyin-dictionary"])


@router.get("")
def list_entries(conn: sqlite3.Connection = Depends(get_db)):
    rows = conn.execute(
        "SELECT * FROM pinyin_dictionary ORDER BY rowid DESC"
    ).fetchall()
    return [dict(r) for r in rows]


@router.post("", status_code=201)
def create_entry(
    entry: DictionaryEntryIn, conn: sqlite3.Connection = Depends(get_db)
):
    if not entry.hanzi.strip() or not entry.pinyin.strip():
        raise HTTPException(400, "hanzi と pinyin は必須です")
    row = {
        "id": str(uuid.uuid4()),
        "hanzi": entry.hanzi.strip(),
        "pinyin": entry.pinyin.strip(),
        "context": entry.context,
    }
    try:
        conn.execute(
            "INSERT INTO pinyin_dictionary (id, hanzi, pinyin, context)"
            " VALUES (:id, :hanzi, :pinyin, :context)",
            row,
        )
        conn.commit()
    except sqlite3.IntegrityError as e:
        raise HTTPException(
            409, f"「{row['hanzi']}」は既に辞書に登録されています。既存の項目を編集してください。"
        ) from e
    return row


@router.put("/{entry_id}")
def update_entry(
    entry_id: str,
    entry: DictionaryEntryIn,
    conn: sqlite3.Connection = Depends(get_db),
):
    existing = conn.execute(
        "SELECT id FROM pinyin_dictionary WHERE id = ?", (entry_id,)
    ).fetchone()
    if existing is None:
        raise HTTPException(404, "entry not found")
    try:
        conn.execute(
            "UPDATE pinyin_dictionary SET hanzi = ?, pinyin = ?, context = ? WHERE id = ?",
            (entry.hanzi.strip(), entry.pinyin.strip(), entry.context, entry_id),
        )
        conn.commit()
    except sqlite3.IntegrityError as e:
        raise HTTPException(
            409, f"「{entry.hanzi.strip()}」は既に辞書に登録されています。"
        ) from e
    return {
        "id": entry_id,
        "hanzi": entry.hanzi.strip(),
        "pinyin": entry.pinyin.strip(),
        "context": entry.context,
    }


@router.delete("/{entry_id}")
def delete_entry(entry_id: str, conn: sqlite3.Connection = Depends(get_db)):
    existing = conn.execute(
        "SELECT id FROM pinyin_dictionary WHERE id = ?", (entry_id,)
    ).fetchone()
    if existing is None:
        raise HTTPException(404, "entry not found")
    conn.execute("DELETE FROM pinyin_dictionary WHERE id = ?", (entry_id,))
    conn.commit()
    return {"deleted": entry_id}

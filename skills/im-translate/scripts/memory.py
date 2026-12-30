"""Private per-chat interpreter preferences. No message history or send permissions."""
import fcntl
import json
import os
from pathlib import Path
import re
import sys
import tempfile


def validate(data):
    if not isinstance(data, dict):
        raise ValueError("expected a JSON object")
    for key, value in data.items():
        if value is None:
            continue  # clear a preference
        if key in ("user_lang", "peer_lang"):
            valid = isinstance(value, str) and re.fullmatch(r"[a-zA-Z]{2,3}(-[A-Za-z0-9]{2,8})*", value)
        elif key == "source":
            valid = value in ("user", "history")
        elif key == "last_id":
            valid = isinstance(value, str) and re.fullmatch(r"[1-9][0-9]{0,19}", value)
        elif key in ("address", "relationship"):
            valid = isinstance(value, str) and len(value) <= 64
        elif key == "glossary":
            valid = isinstance(value, dict) and len(value) <= 12 and all(
                isinstance(v, str) and len(k) <= 48 and len(v) <= 48 for k, v in value.items())
        elif key == "agreements":
            valid = isinstance(value, list) and len(value) <= 5 and all(
                isinstance(v, str) and len(v) <= 100 for v in value)
        else:
            valid = False
        if not valid:
            raise ValueError("invalid preference field or value")


def chat_path(chat, root):
    # Leave existing Telegram paths intact. Other platforms include account
    # and workspace/server so identical display names never share state.
    number = r"[1-9][0-9]{0,19}"
    if re.fullmatch(fr"{number}:{number}", chat):
        return root / "telegram", chat
    if re.fullmatch(r"slack:T[A-Z0-9]{1,31}:[UW][A-Z0-9]{1,31}:[CDG][A-Z0-9]{1,31}", chat):
        return root / "slack", chat.removeprefix("slack:")
    if re.fullmatch(fr"discord:{number}:(?:@me|{number}):{number}", chat):
        return root / "discord", chat.removeprefix("discord:")
    raise ValueError("expected an exact chat ID from list_chats")


def memory(action, chat, root):
    root, chat = chat_path(chat, root)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = root / (chat.replace(':', '-') + '.json')
    with (root / '.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if action == 'forget':
            path.unlink(missing_ok=True)
            return {}
        old = json.loads(path.read_text(encoding='utf8')) if path.exists() else {}
        old.pop("confirm", None)  # Obsolete per-message confirmation policy.
        validate(old)
        if action == 'read':
            return old
        patch = json.load(sys.stdin)
        validate(patch)
        if 'last_id' in patch and int(patch['last_id'] or 0) < int(old.get('last_id', 0)):
            raise ValueError("stale cursor, reload before continuing")
        if ('peer_lang' in patch) != ('source' in patch):
            raise ValueError("update peer_lang and source together")
        if old.get('source') == 'user' and patch.get('source') == 'history':
            patch.pop('peer_lang')
            patch.pop('source')
        new = {k: v for k, v in {**old, **patch}.items() if v is not None}
        if ('peer_lang' in new) != ('source' in new):
            raise ValueError("store peer_lang and source together")
        payload = json.dumps(new, ensure_ascii=False, separators=(',', ':'))
        if len(payload) > 900:
            raise ValueError("shorten preferences before saving")
        with tempfile.NamedTemporaryFile(mode='w', dir=root, encoding='utf8', delete=False) as tmp:
            tmp.write(payload)
        os.replace(tmp.name, path)
        return {'ok': True}


if __name__ == '__main__':
    if len(sys.argv) != 3 or sys.argv[1] not in ('read', 'update', 'forget'):
        sys.exit("usage: memory.py read|update|forget CHAT_ID")
    try:
        root = Path.home() / '.local' / 'state' / 'im-translate'
        print(json.dumps(memory(*sys.argv[1:], root), ensure_ascii=False))
    except (ValueError, OSError) as error:
        sys.exit(str(error))

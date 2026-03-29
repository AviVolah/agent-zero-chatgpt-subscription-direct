import sys
from pathlib import Path

from helpers.api import ApiHandler

PLUGIN_ROOT = Path(__file__).resolve().parents[1]
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from plugin_helpers.chatgpt_provider import clear_auth


class Logout(ApiHandler):
    @classmethod
    def get_methods(cls) -> list[str]:
        return ["POST"]

    @classmethod
    def requires_csrf(cls) -> bool:
        return False

    async def process(self, input, request):
        clear_auth()
        return {"ok": True}

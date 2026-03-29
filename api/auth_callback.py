import sys
from pathlib import Path

from helpers.api import ApiHandler, Response

PLUGIN_ROOT = Path(__file__).resolve().parents[1]
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from plugin_helpers.chatgpt_provider import handle_callback


class AuthCallback(ApiHandler):
    @classmethod
    def get_methods(cls) -> list[str]:
        return ["GET"]

    @classmethod
    def requires_auth(cls) -> bool:
        return False

    @classmethod
    def requires_csrf(cls) -> bool:
        return False

    async def process(self, input, request):
        return Response(handle_callback(request), status=200, mimetype="text/html")

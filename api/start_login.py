import sys
from pathlib import Path

from flask import redirect

from helpers.api import ApiHandler

PLUGIN_ROOT = Path(__file__).resolve().parents[1]
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from plugin_helpers.chatgpt_provider import create_login_redirect


class StartLogin(ApiHandler):
    @classmethod
    def get_methods(cls) -> list[str]:
        return ["GET"]

    @classmethod
    def requires_csrf(cls) -> bool:
        return False

    async def process(self, input, request):
        return redirect(create_login_redirect(request))

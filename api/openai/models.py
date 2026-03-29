import sys
from pathlib import Path

from helpers.api import ApiHandler, Response

PLUGIN_ROOT = Path(__file__).resolve().parents[2]
if str(PLUGIN_ROOT) not in sys.path:
    sys.path.insert(0, str(PLUGIN_ROOT))

from plugin_helpers.chatgpt_provider import build_models_payload, provider_api_key_valid


class Models(ApiHandler):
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
        if not provider_api_key_valid(request):
            return Response(
                response='{"error":{"message":"Invalid or missing provider API key.","type":"invalid_request_error"}}',
                status=401,
                mimetype="application/json",
            )
        return build_models_payload()

import requests
from django.conf import settings


class GatewayError(Exception):
    pass


def _post(url, payload):
    try:
        response = requests.post(url, json=payload, timeout=(5, 20))
        response.raise_for_status()
        return response.json()
    except (requests.RequestException, ValueError) as exc:
        raise GatewayError("Zarinpal request failed") from exc


def _url(url, sandbox):
    return url.replace("www.zarinpal.com", "sandbox.zarinpal.com") if sandbox else url


def create_payment(amount, callback_url, sandbox=True):
    if not settings.ZARINPAL_MERCHANT_ID:
        raise GatewayError("Merchant ID not configured")
    data = _post(
        _url(settings.ZARINPAL_REQUEST_URL, sandbox),
        {
            "merchant_id": settings.ZARINPAL_MERCHANT_ID,
            "amount": int(amount),
            "callback_url": callback_url,
            "description": "شارژ کیف پول سامانه اتوماسیون تغذیه",
            "metadata": {},
        },
    ).get("data", {})
    if data.get("code") != 100 or not data.get("authority"):
        raise GatewayError("Zarinpal did not issue authority")
    base = (
        "https://sandbox.zarinpal.com/pg/StartPay/"
        if sandbox
        else "https://www.zarinpal.com/pg/StartPay/"
    )
    return data["authority"], base + data["authority"]


def verify_payment(authority, amount, sandbox=True):
    return _post(
        _url(settings.ZARINPAL_VERIFY_URL, sandbox),
        {
            "merchant_id": settings.ZARINPAL_MERCHANT_ID,
            "amount": int(amount),
            "authority": authority,
        },
    ).get("data", {})

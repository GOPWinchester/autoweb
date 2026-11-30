from django.urls import path
from . import views

app_name = "meals"

urlpatterns = [
    path("", views.menu, name="menu"),
    path("reserve/<int:option_id>/", views.reserve, name="reserve"),
    path("wallet/topup/", views.start_topup, name="start_topup"),
    path("wallet/callback/", views.payment_callback, name="payment_callback"),
]

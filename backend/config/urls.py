from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.api_urls")),
    path("api/", include("meals.api_urls")),
    path("accounts/", include("accounts.urls")),
    path("", include("meals.urls")),
]

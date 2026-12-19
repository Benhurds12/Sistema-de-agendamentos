from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from apps.agendamentos.views import AtendimentoViewSet, HorarioAgendamentoViewSet
from apps.clientes.views import ClienteViewSet
from apps.locais.views import LocalViewSet
from apps.organizacao.views import OrganizacaoAtualView, logo_publica
from apps.reservas.views import (
    BloqueioViewSet,
    PortalConfigView,
    PortalDisponibilidadeView,
    PortalMarcaView,
    PortalReservaCancelarView,
    PortalReservaCreateView,
    PortalReservaDetalheView,
    RecursoViewSet,
    RegraExpedienteViewSet,
    ReservaViewSet,
)
from apps.tipos_atendimento.views import TipoAtendimentoViewSet

router = DefaultRouter()
router.register("clientes", ClienteViewSet)
router.register("locais", LocalViewSet)
router.register("tipos-atendimento", TipoAtendimentoViewSet)
router.register("horarios", HorarioAgendamentoViewSet)
router.register("atendimentos", AtendimentoViewSet)
router.register("recursos", RecursoViewSet)
router.register("expedientes", RegraExpedienteViewSet)
router.register("bloqueios", BloqueioViewSet)
router.register("reservas", ReservaViewSet)

urlpatterns = [
    path("media/organizacao/logos/<str:arquivo>", logo_publica, name="logo_publica"),
    path("admin/", admin.site.urls),
    path("api/auth/token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("api/auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("api/organizacao/", OrganizacaoAtualView.as_view(), name="organizacao_atual"),
    path("api/publico/marca/", PortalMarcaView.as_view(), name="portal_marca"),
    path("api/publico/<slug:slug>/config/", PortalConfigView.as_view(), name="portal_config"),
    path(
        "api/publico/<slug:slug>/disponibilidade/",
        PortalDisponibilidadeView.as_view(),
        name="portal_disponibilidade",
    ),
    path(
        "api/publico/<slug:slug>/reservas/",
        PortalReservaCreateView.as_view(),
        name="portal_reserva_create",
    ),
    path(
        "api/publico/<slug:slug>/reservas/<uuid:token>/",
        PortalReservaDetalheView.as_view(),
        name="portal_reserva_detalhe",
    ),
    path(
        "api/publico/<slug:slug>/reservas/<uuid:token>/cancelar/",
        PortalReservaCancelarView.as_view(),
        name="portal_reserva_cancelar",
    ),
    path("api/", include(router.urls)),
]

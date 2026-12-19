from datetime import date

from django.db.models import Count, Exists, OuterRef, Q
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, NotFound, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.pagination import LimitOffsetPagination
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.locais.agenda import ativar_agenda_intervalos, atendimentos_legados_futuros, travar_local
from apps.locais.models import Local
from apps.organizacao.models import Organizacao
from apps.organizacao.serializers import OrganizacaoPublicaSerializer
from apps.tipos_atendimento.models import TipoAtendimento

from .filters import ReservaFilter
from .models import Ocupacao, OrigemReserva, Recurso, RegraExpediente, Reserva, StatusReserva, TipoOcupacao
from .serializers import (
    AlterarStatusReservaSerializer,
    BloqueioCreateSerializer,
    BloqueioSerializer,
    CancelarReservaSerializer,
    LocalPublicoSerializer,
    RecursoPublicoSerializer,
    RecursoSerializer,
    RegraExpedienteSerializer,
    RemarcarReservaSerializer,
    ReservaCreatePainelSerializer,
    ReservaPublicaComprovanteSerializer,
    ReservaPublicaCreateSerializer,
    ReservaSerializer,
    ServicoPublicoSerializer,
)
from .services import (
    atualizar_status_reserva,
    calcular_disponibilidade,
    cancelar_reserva,
    criar_reserva,
    liberar_bloqueio,
    remarcar_reserva,
)


def _parse_data_iso(valor: str | None) -> date:
    if not valor:
        raise ValidationError({"data": ["Informe a data no formato YYYY-MM-DD."]})
    try:
        return date.fromisoformat(valor)
    except ValueError as exc:
        raise ValidationError({"data": ["Data inválida. Use o formato YYYY-MM-DD."]}) from exc


class RecursoViewSet(viewsets.ModelViewSet):
    queryset = Recurso.objects.select_related("local").prefetch_related("expedientes", "servicos")
    serializer_class = RecursoSerializer
    filterset_fields = ["local", "tipo", "ativo"]

    def get_queryset(self):
        return super().get_queryset().annotate(
            legado_pendente=Exists(atendimentos_legados_futuros(OuterRef("local_id")))
        )

    @transaction.atomic
    def perform_create(self, serializer):
        local = travar_local(serializer.validated_data["local"].pk)
        if not local.ativo:
            raise ValidationError({"local": ["A unidade precisa estar ativa."]})
        if serializer.validated_data.get("ativo", True) and not atendimentos_legados_futuros(local.pk).exists():
            ativar_agenda_intervalos(local)
        serializer.save(local=local)

    @transaction.atomic
    def perform_update(self, serializer):
        serializer.instance = Recurso.objects.select_for_update().get(pk=serializer.instance.pk)
        serializer.save()

    @action(detail=True, methods=["post"], url_path="ativar-agenda")
    @transaction.atomic
    def ativar_agenda(self, request, pk=None):
        objeto = self.get_object()
        local = travar_local(objeto.local_id)
        recurso = Recurso.objects.select_for_update().get(pk=objeto.pk)
        if not recurso.ativo:
            raise ValidationError({"recurso": ["O recurso precisa estar ativo."]})
        ativar_agenda_intervalos(local)
        return Response(status=status.HTTP_204_NO_CONTENT)


class RegraExpedienteViewSet(viewsets.ModelViewSet):
    queryset = RegraExpediente.objects.select_related("recurso").all()
    serializer_class = RegraExpedienteSerializer
    filterset_fields = ["recurso", "dia_semana", "ativo"]

    @transaction.atomic
    def perform_create(self, serializer):
        Recurso.objects.select_for_update().get(pk=serializer.validated_data["recurso"].pk)
        serializer.save()

    @transaction.atomic
    def perform_update(self, serializer):
        regra = serializer.instance
        destino = serializer.validated_data.get("recurso", regra.recurso)
        ids = {regra.recurso_id, destino.pk}
        list(Recurso.objects.select_for_update().filter(pk__in=ids).order_by("pk"))
        serializer.save()

    @transaction.atomic
    def perform_destroy(self, instance):
        Recurso.objects.select_for_update().get(pk=instance.recurso_id)
        instance.delete()


class BloqueioViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Ocupacao.objects.select_related("recurso").filter(tipo=TipoOcupacao.BLOQUEIO)
    filterset_fields = ["recurso"]

    def get_queryset(self):
        qs = super().get_queryset()
        apenas_ativos = self.request.query_params.get("ativos", "true").lower()
        if apenas_ativos == "true":
            qs = qs.filter(liberada_em__isnull=True)
        return qs

    def get_serializer_class(self):
        if self.action == "create":
            return BloqueioCreateSerializer
        return BloqueioSerializer

    def create(self, request, *args, **kwargs):
        entrada = self.get_serializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        ocupacao = entrada.save()
        return Response(BloqueioSerializer(ocupacao).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="liberar")
    def liberar(self, request, pk=None):
        ocupacao = self.get_object()
        ocupacao = liberar_bloqueio(ocupacao)
        return Response(BloqueioSerializer(ocupacao).data)


class ReservasPagination(LimitOffsetPagination):
    max_limit = 100


class ReservaViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    queryset = Reserva.objects.select_related("recurso", "recurso__local", "servico", "cliente").all()
    filterset_class = ReservaFilter
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    pagination_class = ReservasPagination
    ordering_fields = ["inicio", "id"]
    ordering = ["-inicio"]

    def get_serializer_class(self):
        if self.action == "create":
            return ReservaCreatePainelSerializer
        return ReservaSerializer

    def create(self, request, *args, **kwargs):
        entrada = self.get_serializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        reserva = entrada.save()
        return Response(ReservaSerializer(reserva).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], url_path="disponibilidade")
    def disponibilidade(self, request):
        recurso_id = request.query_params.get("recurso")
        servico_id = request.query_params.get("servico")
        reserva_id = request.query_params.get("remarcacao")
        data_alvo = _parse_data_iso(request.query_params.get("data"))
        if not recurso_id or not servico_id:
            raise ValidationError(
                {"nao_campo": ["Informe os parâmetros recurso, servico e data."]}
            )

        recurso = get_object_or_404(Recurso.objects.select_related("local"), pk=recurso_id)
        servico = get_object_or_404(TipoAtendimento, pk=servico_id)
        remarcacao = None
        if reserva_id:
            remarcacao = get_object_or_404(
                Reserva, pk=reserva_id, servico=servico, status=StatusReserva.CONFIRMADA
            )
        slots = calcular_disponibilidade(
            recurso=recurso,
            servico=servico,
            data_alvo=data_alvo,
            exigir_antecedencia=False,
            exigir_horizonte=False,
            remarcacao=remarcacao,
        )
        return Response([{"inicio": s.inicio.isoformat(), "fim": s.fim.isoformat()} for s in slots])

    @action(detail=True, methods=["post"], url_path="remarcar")
    def remarcar(self, request, pk=None):
        reserva = self.get_object()
        entrada = RemarcarReservaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        reserva = remarcar_reserva(
            reserva,
            novo_inicio=entrada.validated_data["inicio"],
            novo_recurso=entrada.validated_data.get("recurso"),
        )
        return Response(ReservaSerializer(reserva).data)

    @action(detail=True, methods=["post"], url_path="cancelar")
    def cancelar(self, request, pk=None):
        reserva = self.get_object()
        entrada = CancelarReservaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        reserva = cancelar_reserva(
            reserva, motivo=entrada.validated_data.get("motivo", ""), por_portal=False
        )
        return Response(ReservaSerializer(reserva).data)

    @action(detail=True, methods=["patch"], url_path="status")
    def alterar_status(self, request, pk=None):
        reserva = self.get_object()
        entrada = AlterarStatusReservaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        reserva = atualizar_status_reserva(
            reserva,
            novo_status=entrada.validated_data["status"],
            relatorio=entrada.validated_data.get("relatorio", ""),
            motivo=entrada.validated_data.get("motivo", ""),
        )
        return Response(ReservaSerializer(reserva).data)

    @action(detail=False, methods=["get"])
    def indicadores(self, request):
        qs = self.filter_queryset(self.get_queryset())
        dados = qs.aggregate(
            total=Count("id"),
            confirmadas=Count("id", filter=Q(status=StatusReserva.CONFIRMADA)),
            realizadas=Count("id", filter=Q(status=StatusReserva.REALIZADA)),
            canceladas=Count("id", filter=Q(status=StatusReserva.CANCELADA)),
            nao_compareceram=Count("id", filter=Q(status=StatusReserva.NAO_COMPARECEU)),
        )
        return Response(dados)


# ---------------------------------------------------------------------------
# Portal Público — isolado do JWT administrativo (`authentication_classes = []`)
# ---------------------------------------------------------------------------


def _obter_organizacao_publica(slug: str) -> Organizacao:
    org = Organizacao.objects.filter(slug=slug, ativa=True).first()
    if org is None:
        raise NotFound("Organização não encontrada.")
    return org


class PortalPublicoBaseView(APIView):
    """Separa as rotas públicas do JWT administrativo e aplica throttling dedicado."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "portal_leitura"


class LinkReservaExpirado(APIException):
    status_code = status.HTTP_410_GONE
    default_detail = "Este link de reserva já expirou."


class PortalComprovanteView(PortalPublicoBaseView):
    def finalize_response(self, request, response, *args, **kwargs):
        resposta = super().finalize_response(request, response, *args, **kwargs)
        resposta["Cache-Control"] = "no-store"
        resposta["Referrer-Policy"] = "no-referrer"
        return resposta

    @staticmethod
    def verificar_validade(reserva):
        if reserva.token_expira_em is None or timezone.now() >= reserva.token_expira_em:
            raise LinkReservaExpirado()

    def obter_reserva(self, slug, token):
        _obter_organizacao_publica(slug)
        reserva = get_object_or_404(
            Reserva.objects.select_related("recurso", "recurso__local", "servico"),
            token_publico=token,
        )
        self.verificar_validade(reserva)
        return reserva


class PortalConfigView(PortalPublicoBaseView):
    def get(self, request, slug: str):
        org = _obter_organizacao_publica(slug)
        recursos = (
            Recurso.objects.select_related("local")
            .prefetch_related("servicos")
            .filter(ativo=True, local__ativo=True)
            .filter(
                Q(local__agenda_intervalos=True)
                | ~Exists(atendimentos_legados_futuros(OuterRef("local_id")))
            )
            .order_by("nome")
        )
        locais = Local.objects.filter(pk__in=recursos.order_by().values("local_id")).order_by("nome")
        servicos = TipoAtendimento.objects.filter(ativo=True).order_by("nome")
        if not recursos.filter(servicos__isnull=True).exists():
            servicos = servicos.filter(recursos__in=recursos).distinct()
        return Response(
            {
                "organizacao": OrganizacaoPublicaSerializer(org, context={"request": request}).data,
                "locais": LocalPublicoSerializer(locais, many=True).data,
                "servicos": ServicoPublicoSerializer(servicos, many=True).data,
                "recursos": RecursoPublicoSerializer(recursos, many=True).data,
            }
        )


class PortalMarcaView(PortalPublicoBaseView):
    def get(self, request):
        org = Organizacao.objects.filter(ativa=True).order_by("id").first()
        if org is None:
            raise NotFound("Marca ainda não publicada.")
        dados = OrganizacaoPublicaSerializer(org, context={"request": request}).data
        return Response({campo: dados[campo] for campo in (
            "nome", "slug", "subtitulo", "logo_url", "modo_logo", "cor_primaria", "segmento", "mensagem_publica",
        )})


class PortalDisponibilidadeView(PortalPublicoBaseView):
    def get(self, request, slug: str):
        _obter_organizacao_publica(slug)
        recurso_id = request.query_params.get("recurso")
        servico_id = request.query_params.get("servico")
        data_alvo = _parse_data_iso(request.query_params.get("data"))
        if not recurso_id or not servico_id:
            raise ValidationError(
                {"nao_campo": ["Informe recurso, servico e data para consultar disponibilidade."]}
            )

        recurso = get_object_or_404(
            Recurso.objects.select_related("local"), pk=recurso_id, ativo=True, local__ativo=True
        )
        servico = get_object_or_404(TipoAtendimento, pk=servico_id, ativo=True)
        slots = calcular_disponibilidade(
            recurso=recurso,
            servico=servico,
            data_alvo=data_alvo,
            exigir_antecedencia=True,
            exigir_horizonte=True,
        )
        return Response([{"inicio": s.inicio.isoformat(), "fim": s.fim.isoformat()} for s in slots])


class PortalReservaCreateView(PortalComprovanteView):
    throttle_scope = "portal_reserva"

    def post(self, request, slug: str):
        _obter_organizacao_publica(slug)
        entrada = ReservaPublicaCreateSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)

        chave = entrada.validated_data.get("chave_idempotencia") or request.headers.get(
            "Idempotency-Key", ""
        )
        reserva, criada = criar_reserva(
            recurso=entrada.validated_data["recurso"],
            servico=entrada.validated_data["servico"],
            inicio=entrada.validated_data["inicio"],
            contato_nome=entrada.validated_data["contato_nome"],
            contato_telefone=entrada.validated_data.get("contato_telefone", ""),
            contato_email=entrada.validated_data.get("contato_email", ""),
            observacoes=entrada.validated_data.get("observacoes", ""),
            origem=OrigemReserva.PORTAL,
            chave_idempotencia=chave,
        )
        self.verificar_validade(reserva)
        codigo = status.HTTP_201_CREATED if criada else status.HTTP_200_OK
        return Response(ReservaPublicaComprovanteSerializer(reserva).data, status=codigo)


class PortalReservaDetalheView(PortalComprovanteView):
    """GET apenas exibe o comprovante; nunca executa mutação."""

    def get(self, request, slug: str, token):
        reserva = self.obter_reserva(slug, token)
        return Response(ReservaPublicaComprovanteSerializer(reserva).data)


class PortalReservaCancelarView(PortalComprovanteView):
    """Cancelamento público exige POST e respeita validade do token e antecedência."""

    throttle_scope = "portal_reserva"

    def post(self, request, slug: str, token):
        reserva = self.obter_reserva(slug, token)

        entrada = CancelarReservaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        reserva = cancelar_reserva(
            reserva, motivo=entrada.validated_data.get("motivo", ""), por_portal=True
        )
        return Response(ReservaPublicaComprovanteSerializer(reserva).data)

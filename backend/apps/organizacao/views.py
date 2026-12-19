from django.http import FileResponse, Http404
from django.views.decorators.http import require_safe
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Organizacao
from .serializers import OrganizacaoSerializer


class OrganizacaoAtualView(APIView):
    """Leitura e atualização da organização ativa no painel administrativo."""

    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        org = Organizacao.obter_ativa()
        return Response(OrganizacaoSerializer(org, context={"request": request}).data)

    def patch(self, request):
        org = Organizacao.obter_ativa()
        serializer = OrganizacaoSerializer(
            org, data=request.data, partial=True, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


@require_safe
def logo_publica(request, arquivo):
    nome = f"organizacao/logos/{arquivo}"
    org = Organizacao.objects.filter(ativa=True, logo=nome).first()
    if org is None:
        raise Http404()
    try:
        resposta = FileResponse(org.logo.open("rb"))
    except FileNotFoundError as exc:
        raise Http404() from exc
    resposta["X-Content-Type-Options"] = "nosniff"
    resposta["Cache-Control"] = "no-cache"
    return resposta

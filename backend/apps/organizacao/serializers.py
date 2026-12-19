from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import APIException

from .models import Organizacao


class MarcaAtualizada(APIException):
    status_code = 409
    default_detail = "A marca publicada mudou desde que este rascunho foi aberto. Recarregue a marca publicada antes de enviar."


class OrganizacaoSerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()
    remover_logo = serializers.BooleanField(write_only=True, required=False, default=False)
    versao_publicada = serializers.DateTimeField(write_only=True, required=False)

    class Meta:
        model = Organizacao
        fields = [
            "id",
            "nome",
            "slug",
            "subtitulo",
            "logo",
            "logo_url",
            "remover_logo",
            "versao_publicada",
            "modo_logo",
            "cor_primaria",
            "segmento",
            "mensagem_publica",
            "fuso_horario",
            "passo_disponibilidade_minutos",
            "antecedencia_minima_minutos",
            "antecedencia_cancelamento_minutos",
            "horizonte_maximo_dias",
            "atualizado_em",
        ]
        read_only_fields = ["id", "logo_url", "atualizado_em"]
        extra_kwargs = {"logo": {"write_only": True, "required": False, "allow_null": True}}

    def get_logo_url(self, obj: Organizacao) -> str | None:
        if not obj.logo:
            return None
        request = self.context.get("request")
        if request is not None:
            return request.build_absolute_uri(obj.logo.url)
        return obj.logo.url

    def update(self, instance: Organizacao, validated_data: dict) -> Organizacao:
        remover_logo = validated_data.pop("remover_logo", False)
        versao = validated_data.pop("versao_publicada", None)
        with transaction.atomic():
            atual = Organizacao.objects.select_for_update().get(pk=instance.pk)
            if versao is not None and versao != atual.atualizado_em:
                raise MarcaAtualizada()
            nome_anterior = atual.logo.name
            storage = atual.logo.storage
            if remover_logo and "logo" not in validated_data:
                validated_data["logo"] = None
            salva = super().update(atual, validated_data)
            if nome_anterior and nome_anterior != salva.logo.name:
                transaction.on_commit(lambda: storage.delete(nome_anterior), robust=True)
            return salva

    def validate_fuso_horario(self, valor):
        try:
            ZoneInfo(valor)
        except (ValueError, ZoneInfoNotFoundError) as exc:
            raise serializers.ValidationError("Informe um fuso IANA válido, como America/Fortaleza.") from exc
        return valor

    def validate_logo(self, arquivo):
        if arquivo is None:
            return arquivo
        if arquivo.image.format not in {"PNG", "JPEG", "WEBP"}:
            raise serializers.ValidationError("Envie uma imagem PNG, JPEG ou WebP.")
        if arquivo.size > 1_500_000 or max(arquivo.image.size) > 2048:
            raise serializers.ValidationError("Use até 1,5 MB e 2048 px no lado maior.")
        return arquivo


class OrganizacaoPublicaSerializer(serializers.ModelSerializer):
    """Subconjunto estritamente público da marca e políticas do portal."""

    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Organizacao
        fields = [
            "nome",
            "slug",
            "subtitulo",
            "logo_url",
            "modo_logo",
            "cor_primaria",
            "segmento",
            "mensagem_publica",
            "fuso_horario",
            "passo_disponibilidade_minutos",
            "antecedencia_minima_minutos",
            "antecedencia_cancelamento_minutos",
            "horizonte_maximo_dias",
        ]
        read_only_fields = fields

    def get_logo_url(self, obj: Organizacao) -> str | None:
        if not obj.logo:
            return None
        request = self.context.get("request")
        if request is not None:
            return request.build_absolute_uri(obj.logo.url)
        return obj.logo.url

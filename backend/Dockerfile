FROM python:3.13-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

EXPOSE 8000

# Aplica migrations antes de subir o servidor.
# Em producao (DEBUG=False), sobe com Gunicorn; em dev (DEBUG=True), runserver.
# A criacao do usuario padrao fica fora do boot por seguranca (opt-in explicito).
CMD ["sh", "-c", "python manage.py migrate && if [ \"$CRIAR_USUARIO_PADRAO_DEV\" = \"true\" ] && [ \"$DEBUG\" = \"True\" ]; then python manage.py criar_usuario_padrao; fi && if [ \"$DEBUG\" = \"True\" ]; then python manage.py runserver 0.0.0.0:8000; else gunicorn config.wsgi:application --bind 0.0.0.0:8000 --workers 2; fi"]

# server/pdfimport/Dockerfile
# Reads PDFs for « Import a PDF » (server.py) with MinerU
# (https://github.com/opendatalab/MinerU), free software under its own
# licence, Apache 2.0 with terms, which asks online services to say that they
# use it: the import dialog and the guide do. Its packages (requirements.txt)
# and its models (models.txt, 2 GB) are fixed, with their checksums; the
# running container reaches no network but the collaboration server's.
FROM python:3.12-slim AS models
WORKDIR /build
COPY models.py models.txt ./
RUN python models.py /models

FROM python:3.12-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends libvulkan1 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt ./
# jieba comes as its source only, in Python alone.
RUN pip install --no-cache-dir --only-binary :all: --no-binary jieba --require-hashes -r requirements.txt
COPY --from=models /models /models
COPY server.py convert.py mineru.yaml ./
ENV MINERU_CONFIG=/app/mineru.yaml \
    MODELS_DIR=/models \
    WORK_DIR=/work \
    ORT_DISABLE_TELEMETRY=1 \
    PYTHONDONTWRITEBYTECODE=1
RUN mkdir /work && chown 65534:65534 /work
USER 65534:65534
EXPOSE 8020

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8020/health', timeout=4)" || exit 1

CMD ["python", "server.py"]

FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/models \
    HF_HUB_DISABLE_XET=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    git curl build-essential redis-server && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
# Install the CPU-only PyTorch build first so sentence-transformers doesn't pull
# in the multi-GB NVIDIA CUDA stack (no GPU is used for inference here).
RUN pip install --no-cache-dir torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download the embedding model so first request isn't slow / offline-safe.
RUN python -c "from sentence_transformers import SentenceTransformer; \
    SentenceTransformer('all-MiniLM-L6-v2')"

COPY . .
RUN chmod +x start.sh

# Hugging Face Spaces expects the app on 7860; PORT env overrides it elsewhere.
EXPOSE 7860

# start.sh runs the Celery worker + the API together in this one container.
CMD ["./start.sh"]

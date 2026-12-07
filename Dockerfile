FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-bookworm
ENV PYTHONUNBUFFERED=1 BIZINTEL_HOST=0.0.0.0 BIZINTEL_RELEASE_MODE=hosted PORT=8080 BIZINTEL_DB_PATH=/var/lib/bizintel/bizintel.sqlite3
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=frontend /app/frontend/dist /app/frontend/dist
RUN install -d -o 10001 -g 10001 /var/lib/bizintel
USER 10001:10001
EXPOSE 8080
CMD ["python", "-m", "app.release"]

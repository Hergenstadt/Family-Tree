# SPDX-FileCopyrightText: 2026 Hergenstadt
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
FROM python:3.13-alpine
RUN apk add --no-cache tzdata
COPY server.py /srv/server.py
COPY app /srv/app
COPY LICENSE NOTICE /srv/
ENV DATA_DIR=/data PORT=8080 PYTHONDONTWRITEBYTECODE=1
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=6s --retries=3 --start-period=15s \
  CMD python -c "import os,urllib.request as u; u.urlopen('http://127.0.0.1:'+os.environ.get('PORT','8080')+'/api/health', timeout=4)"
CMD ["python", "-u", "/srv/server.py"]

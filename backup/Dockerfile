# Same pinned image as the db service so pg_dump always matches the server version.
FROM postgres:19.0-alpine3.24
RUN apk add --no-cache bash
COPY backup.sh /backup.sh
RUN chmod 0755 /backup.sh
# Non-root: the image's built-in postgres user (uid 70).
USER postgres
ENV TZ=Asia/Jerusalem
HEALTHCHECK --interval=5m --timeout=10s --start-period=30s --start-interval=3s --retries=1 \
  CMD ["/backup.sh", "--healthcheck"]
ENTRYPOINT ["/backup.sh"]

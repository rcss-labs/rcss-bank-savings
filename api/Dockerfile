FROM golang:1.27.4-alpine3.24 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/bank ./cmd/bank

FROM debian:trixie-20261123-slim
RUN groupadd --gid 10001 bank && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin bank
COPY --from=build /out/bank /usr/local/bin/bank
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=5 CMD ["bank", "healthcheck"]
ENTRYPOINT ["bank"]

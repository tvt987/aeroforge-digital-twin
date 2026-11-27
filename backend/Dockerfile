# syntax=docker/dockerfile:1.7
# Multi-stage production build for AeroForge .NET 10 Industrial SCADA Minimal API

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY AeroForge.sln ./
COPY src/AeroForge.Domain/AeroForge.Domain.csproj src/AeroForge.Domain/
COPY src/AeroForge.Api/AeroForge.Api.csproj src/AeroForge.Api/
RUN dotnet restore src/AeroForge.Api/AeroForge.Api.csproj

COPY src/ ./src/
RUN dotnet publish src/AeroForge.Api/AeroForge.Api.csproj \
    -c Release \
    -o /app/publish \
    --no-restore \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
LABEL org.opencontainers.image.title="AeroForge .NET 10 SCADA Backend"
LABEL org.opencontainers.image.version="2.0.0"

WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
ENV DOTNET_EnableDiagnostics=0

COPY --from=build /app/publish ./

USER $APP_UID
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["dotnet", "AeroForge.Api.dll"]

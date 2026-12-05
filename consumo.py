"""Carga, validación y agregación del reporte de facturación de Osinergmin."""

import argparse
import csv
from datetime import date
from hashlib import file_digest
import json
from pathlib import Path
import re
import shutil
from tempfile import NamedTemporaryFile
from urllib.request import Request, urlopen


FUENTE = (
    "https://www.datosabiertos.gob.pe/sites/default/files/"
    "Reporte%20del%20consumo%20de%20energ%C3%ADa%20el%C3%A9ctrica.csv"
)
SHA256_PUBLICADO = "7794aaee05d120bb8f956d55ff6ca2fe97c4b9b33f8bd9ac0d06038d4bf32d6a"
INICIO = 202401
FIN = 202604
COLUMNAS = (
    "FECHA_CORTE", "FECHA_EMISION", "MES_FACTURACION", "COD_EMPRESA",
    "RAZON_SOCIAL", "GRUPO", "COD_SIS_ELECTR", "COD_TARIFA", "CTARIFA",
    "ATARIFA", "USO", "SUMINISTROS", "PROMEDIO_CONSUMO",
)
NULOS = {"", "nan", "null"}


def sha256(ruta):
    with Path(ruta).open("rb") as archivo:
        return file_digest(archivo, "sha256").hexdigest()


def descargar(destino, url=FUENTE, huella=SHA256_PUBLICADO):
    """Guarda una copia validada en el entorno que ejecuta el análisis."""
    destino = Path(destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    if destino.is_file() and huella and sha256(destino) == huella:
        return destino

    solicitud = Request(url, headers={
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/145.0.0.0 Safari/537.36",
        "Accept": "text/csv, application/octet-stream, */*",
    })
    with NamedTemporaryFile(dir=destino.parent, delete=False) as archivo:
        temporal = Path(archivo.name)
    try:
        with urlopen(solicitud, timeout=45) as respuesta, temporal.open("wb") as archivo:
            shutil.copyfileobj(respuesta, archivo)
        if huella and sha256(temporal) != huella:
            raise ValueError("El CSV descargado tiene una huella distinta de la versión documentada.")
        temporal.replace(destino)
    finally:
        temporal.unlink(missing_ok=True)
    return destino


def validar(ruta, inicio=INICIO, fin=FIN):
    cortes = set()
    meses = set()
    claves = set()
    fuera = {}
    enteros = re.compile(r"[0-9]+")
    consumos = re.compile(r"[0-9]{1,16}(\.[0-9]{1,2})?")

    for limite in (inicio, fin):
        date(limite // 100, limite % 100, 1)
    if inicio > fin:
        raise ValueError("El inicio del período debe ser anterior o igual al fin.")

    with Path(ruta).open(encoding="utf-8-sig", newline="") as archivo:
        lector = csv.reader(archivo, delimiter=";", strict=True)
        if tuple(next(lector, [])) != COLUMNAS:
            raise ValueError("El encabezado no coincide con las 13 columnas del reporte oficial.")
        for numero, fila in enumerate(lector, start=2):
            if len(fila) != len(COLUMNAS):
                raise ValueError(f"Registro {numero}: se esperaban 13 campos.")
            corte, emision, periodo, empresa, razon, grupo, sistema, tarifa, ct, _, uso, sumin, promedio = (
                valor.strip() for valor in fila
            )
            if not (re.fullmatch(r"[0-9]{8}", corte) and re.fullmatch(r"[0-9]{8}", emision)
                    and re.fullmatch(r"[0-9]{4}(0[1-9]|1[0-2])", periodo) and int(periodo[:4]) > 0):
                raise ValueError(f"Registro {numero}: un campo de fecha tiene un formato inválido.")
            if any(valor.casefold() in NULOS for valor in (empresa, razon, grupo, sistema, ct, uso)):
                raise ValueError(f"Registro {numero}: falta una dimensión de análisis.")
            if not (enteros.fullmatch(tarifa) and int(tarifa) <= 2147483647
                    and enteros.fullmatch(sumin) and int(sumin) <= 9223372036854775807
                    and consumos.fullmatch(promedio)):
                raise ValueError(f"Registro {numero}: tarifa, suministros o consumo promedio inválidos.")

            mes = int(periodo)
            clave = (mes, empresa, sistema, int(tarifa), uso)
            if clave in claves:
                raise ValueError(f"Registro {numero}: clave de facturación duplicada {clave}.")
            claves.add(clave)
            cortes.add(corte)
            if inicio <= mes <= fin:
                meses.add(mes)
            else:
                fuera[periodo] = fuera.get(periodo, 0) + 1

    if len(cortes) != 1 or not meses:
        raise ValueError("Se requiere una fecha de corte común y registros dentro del período.")
    corte = next(iter(cortes))
    date.fromisoformat(f"{corte[:4]}-{corte[4:6]}-{corte[6:]}")
    return {
        "filas_origen": len(claves),
        "filas_analizadas": len(claves) - sum(fuera.values()),
        "fuera_periodo": dict(sorted(fuera.items())),
        "meses": sorted(meses),
        "corte": corte,
        "sha256": sha256(ruta),
    }


def leer_spark(spark, ruta):
    from pyspark.sql import functions as F

    tipos = {"MES_FACTURACION": "INT", "COD_TARIFA": "INT", "SUMINISTROS": "BIGINT",
             "PROMEDIO_CONSUMO": "DECIMAL(18, 2)"}
    esquema = ", ".join(f"{columna} {tipos.get(columna, 'STRING')}" for columna in COLUMNAS)
    tabla = spark.read.csv(Path(ruta).resolve().as_posix(), schema=esquema, header=True, sep=";",
                           mode="FAILFAST", ignoreLeadingWhiteSpace=True, ignoreTrailingWhiteSpace=True)
    return tabla.select(*(F.trim(c).alias(c) if c not in tipos else F.col(c) for c in COLUMNAS))


def exportar_dashboard(raw, calidad, destino):
    from pyspark.sql import functions as F

    dimensiones = ["MES_FACTURACION", "COD_EMPRESA", "RAZON_SOCIAL", "GRUPO", "USO"]
    resumen = (raw.filter(F.col("MES_FACTURACION").isin(calidad["meses"]))
               .groupBy(*dimensiones)
               .agg(F.sum("SUMINISTROS").alias("suministros"),
                    F.sum(F.col("PROMEDIO_CONSUMO") * F.col("SUMINISTROS")).alias("kwh"),
                    F.count("*").alias("filas"))
               .orderBy(*dimensiones).collect())
    if sum(fila.filas for fila in resumen) != calidad["filas_analizadas"]:
        raise ValueError("Las filas procesadas por Spark no coinciden con la validación del CSV.")
    datos = {
        "calidad": calidad,
        "registros": [[*(fila[c] for c in dimensiones), fila.suministros, int(fila.kwh * 100)]
                      for fila in resumen],
    }
    destino = Path(destino)
    destino.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=destino.parent, delete=False) as archivo:
        temporal = Path(archivo.name)
    try:
        with temporal.open("w", encoding="utf-8") as archivo:
            archivo.write("window.CONSUMO_OSINERGMIN = ")
            json.dump(datos, archivo, ensure_ascii=False, separators=(",", ":"))
            archivo.write(";\n")
        temporal.replace(destino)
    finally:
        temporal.unlink(missing_ok=True)
    return datos


def main():
    from pyspark.sql import SparkSession

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, help="Archivo local. Por defecto se descarga el CSV oficial.")
    parser.add_argument("--salida", type=Path, default=Path("dashboard/dist/datos.js"))
    parser.add_argument("--inicio", type=int, default=INICIO, metavar="AAAAMM")
    parser.add_argument("--fin", type=int, default=FIN, metavar="AAAAMM")
    args = parser.parse_args()
    ruta = args.csv if args.csv is not None else descargar(Path(".work/osinergmin.csv"))
    calidad = validar(ruta, args.inicio, args.fin)
    spark = (SparkSession.builder.master("local[2]").appName("Consumo OSINERGMIN")
             .config("spark.ui.enabled", "false").config("spark.sql.shuffle.partitions", "8")
             .getOrCreate())
    try:
        spark.sparkContext.setLogLevel("WARN")
        datos = exportar_dashboard(leer_spark(spark, ruta), calidad, args.salida)
    finally:
        spark.stop()
    print(json.dumps(calidad, ensure_ascii=False))
    print(f"{len(datos['registros']):,} grupos exportados a {args.salida}")


if __name__ == "__main__":
    main()

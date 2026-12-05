# Consumo eléctrico del Perú con PySpark

Proyecto de Cómputo Distribuido y Paralelo (UPAO). Analiza la facturación eléctrica publicada por Osinergmin con PySpark: valida el CSV, compara modelos de predicción con validación temporal, detecta variaciones inusuales y mide el rendimiento secuencial y paralelo.

## Resultados principales

Corte de prueba: octubre de 2025 a abril de 2026 (40.326 registros). Todos los números salen de ejecutar el notebook completo en GitHub Actions y están en [`resultados/`](./resultados).

| Modelo | RMSE (log) | WAPE (%) | WAPE ponderado (%) |
|---|---|---|---|
| Mes anterior (línea base) | 0,3989 | 19,66 | 3,64 |
| Mismo mes del año anterior | 0,6265 | 35,11 | 5,16 |
| Regresión lineal | 0,3841 | 20,58 | 7,97 |
| **Random Forest (modelo del Paso 5)** | **0,3811** | 20,24 | 3,49 |
| Random Forest + rezagos extra (opcional) | **0,3682** | **19,22** | 3,52 |
| Gradient Boosting | 0,4211 | 21,94 | **3,43** |

- El Random Forest original mejora a la línea base en RMSE y R² (0,968 frente a 0,965) y en WAPE ponderado, pero no en WAPE simple. Con rezagos extra (Paso 8b, opcional) mejora en todo salvo el ponderado. Repetir el mes anterior ya es un predictor muy fuerte.
- El consumo total predicho queda 1,02 % por debajo del real. El 5,98 % de los registros se marca como variación inusual.
- Con 4 núcleos el speedup del entrenamiento es de 2,16x (eficiencia 0,54); con 2 núcleos, 1,78x (eficiencia 0,89). Los tiempos dependen de la máquina de GitHub Actions y varían entre ejecuciones.

Detalle en `resultados/` (tablas CSV, `resultados.json` y figuras) y en el informe del proyecto.

## CSV

[Descargar el CSV oficial (43 MB)](https://www.datosabiertos.gob.pe/sites/default/files/Reporte%20del%20consumo%20de%20energ%C3%ADa%20el%C3%A9ctrica.csv) · [Página del dataset](https://www.datosabiertos.gob.pe/dataset/reporte-del-consumo-de-energ%C3%ADa-el%C3%A9ctrica-kwh-mes-organismo-supervisor-de-la-inversi%C3%B3n-en)

## Abrir en Colab

[Abrir el proyecto en Google Colab](https://colab.research.google.com/github/MisterChocho/osinergmin-consumo-spark/blob/main/Proyecto_OSINERGMIN_ConsumoSpark.ipynb)

Ejecuta las celdas de arriba hacia abajo. El notebook descarga el CSV oficial en la sesión de Colab y verifica su huella. El Paso 9 (benchmark) va al final porque reinicia Spark.

Si el repositorio es privado, en la pestaña **GitHub** de Colab activa **Incluir repositorios privados** y autoriza el acceso. También puedes descargar el `.ipynb` y subirlo desde **Archivo → Subir notebook**.

El paso 1 incluye **Explorar el CSV por filas**: muestra las 13 columnas y hasta 500 filas por consulta.

## Datos y validación

La edición de referencia abarca enero de 2024 a abril de 2026, con corte al 5 de junio de 2026. El CSV tiene 160.270 filas. La validación exige el encabezado de 13 columnas, números y meses válidos, claves de facturación únicas y una fecha de corte común. Se excluye del período analizado una fila de diciembre de 2020. El CSV de entrada se identifica con la huella SHA-256 `7794aaee05d120bb8f956d55ff6ca2fe97c4b9b33f8bd9ac0d06038d4bf32d6a`.

Fuente de los datos y licencia Open Data Commons Attribution. [Osinergmin en la Plataforma Nacional de Datos Abiertos](https://www.datosabiertos.gob.pe/dataset/reporte-del-consumo-de-energ%C3%ADa-el%C3%A9ctrica-kwh-mes-organismo-supervisor-de-la-inversi%C3%B3n-en) · [Descarga directa del CSV](https://www.datosabiertos.gob.pe/sites/default/files/Reporte%20del%20consumo%20de%20energ%C3%ADa%20el%C3%A9ctrica.csv)

## Dashboard

Abre `dashboard/dist/index.html` para explorar el resumen local. Incluye filtros por período, empresa, grupo y uso, gráficos de evolución y ranking, una tabla mensual descargable y una sección con la comparación de modelos, el consumo real frente al predicho y el rendimiento por núcleos (se llena con `dashboard/dist/modelo.js`, que genera el notebook). El consumo estimado suma, para cada fila de la fuente, el consumo promedio multiplicado por la cantidad de suministros. La suma de suministros por mes incluye observaciones repetidas de un mismo suministro a lo largo del tiempo.

Para regenerar `dashboard/dist/datos.js` con Python 3.11 o posterior y Java 17 o 21:

```sh
python -m pip install -r requirements.txt
python consumo.py
```

Usa `python consumo.py --csv "ruta/al/reporte.csv"` para procesar una copia local. En Colab, el mismo resumen se genera en `/content/salida/datos.js`. Cuando Osinergmin publique otro corte, revisa el esquema y el período antes de actualizar la huella y los límites en `consumo.py` y en la celda de utilidades del notebook. El dashboard muestra el corte indicado por el resumen publicado.


## Verificación y resultados automáticos

El workflow `Verificar notebook completo` (ejecución manual desde la pestaña Actions) corre el notebook de principio a fin en un entorno limpio y comprueba las salidas. Las figuras, las tablas y `resultados.json` quedan como artefacto descargable de esa ejecución. Para actualizar `resultados/` y `dashboard/dist/modelo.js`, copia ahí los archivos del artefacto.

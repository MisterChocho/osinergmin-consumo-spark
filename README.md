# Consumo eléctrico del Perú con PySpark

Proyecto de Cómputo Distribuido y Paralelo (UPAO). Analiza la facturación eléctrica publicada por Osinergmin con PySpark: valida el CSV, entrena un Random Forest frente a una línea base con validación temporal, detecta variaciones inusuales y mide el rendimiento secuencial y paralelo.

## Resultados principales

Corte de prueba: octubre de 2025 a abril de 2026 (40.326 registros). Los números salen de ejecutar el notebook completo en Google Colab y están en [`resultados/`](./resultados). Son las mismas cifras del informe. El Random Forest puede variar en el cuarto decimal entre ejecuciones y los tiempos dependen de la máquina.

| Modelo | RMSE (log) | MAE (log) | R² | MAE (kWh por suministro) |
|---|---|---|---|---|
| Mes anterior (línea base) | 0,3989 | 0,1175 | 0,9645 | 519,9 |
| **Random Forest** | **0,3818** | 0,1231 | **0,9675** | 526,4 |

- El Random Forest mejora a la línea base en RMSE y R², pero no en MAE: repetir el mes anterior ya es un predictor muy fuerte. La mejora del RMSE es distinguible de cero (bootstrap, IC 95 % = [0,0011; 0,0347]) y se concentra en los cambios grandes de consumo.
- Variaciones inusuales (umbral de 5 desviaciones robustas por tipo de uso, series con 10 o más suministros): 616 de 25.010 registros evaluados (2,46 %).
- Entrenamiento con 1 núcleo frente a 2 núcleos (nodo de Google Colab): 59,9 s frente a 54,3 s, speedup 1,10x y eficiencia 0,55; con los datos replicados tres veces el speedup sigue en 1,10x. Los tiempos dependen de la máquina y varían entre ejecuciones.

Detalle en `resultados/` (`resultados.json` y benchmark) y en el informe del proyecto.

## CSV

[Descargar el CSV oficial (43 MB)](https://www.datosabiertos.gob.pe/sites/default/files/Reporte%20del%20consumo%20de%20energ%C3%ADa%20el%C3%A9ctrica.csv) · [Página del dataset](https://www.datosabiertos.gob.pe/dataset/reporte-del-consumo-de-energ%C3%ADa-el%C3%A9ctrica-kwh-mes-organismo-supervisor-de-la-inversi%C3%B3n-en)

## Abrir en Colab

[Abrir el proyecto en Google Colab](https://colab.research.google.com/github/MisterChocho/osinergmin-consumo-spark/blob/main/Proyecto_OSINERGMIN_ConsumoSpark.ipynb)

Ejecuta las celdas de arriba hacia abajo. El notebook descarga el CSV oficial en la sesión de Colab y verifica su huella. El Paso 5 (1 núcleo frente a todos) reinicia Spark y el Paso 6 vuelve a crear la sesión.

Si el repositorio es privado, en la pestaña **GitHub** de Colab activa **Incluir repositorios privados** y autoriza el acceso. También puedes descargar el `.ipynb` y subirlo desde **Archivo → Subir notebook**.

## Datos y validación

La edición de referencia abarca enero de 2024 a abril de 2026, con corte al 5 de junio de 2026. El CSV tiene 160.270 filas. La validación exige el encabezado de 13 columnas, números y meses válidos, claves de facturación únicas y una fecha de corte común. Se excluye del período analizado una fila de diciembre de 2020. El CSV de entrada se identifica con la huella SHA-256 `7794aaee05d120bb8f956d55ff6ca2fe97c4b9b33f8bd9ac0d06038d4bf32d6a`.

Fuente de los datos y licencia Open Data Commons Attribution. [Osinergmin en la Plataforma Nacional de Datos Abiertos](https://www.datosabiertos.gob.pe/dataset/reporte-del-consumo-de-energ%C3%ADa-el%C3%A9ctrica-kwh-mes-organismo-supervisor-de-la-inversi%C3%B3n-en) · [Descarga directa del CSV](https://www.datosabiertos.gob.pe/sites/default/files/Reporte%20del%20consumo%20de%20energ%C3%ADa%20el%C3%A9ctrica.csv)

## Dashboard

Versión publicada: https://misterchocho.github.io/osinergmin-consumo-spark/

Abre `dashboard/dist/index.html` para explorar el resumen local. Incluye filtros por período, empresa, grupo y uso, gráficos de evolución y ranking, una tabla mensual descargable y una sección con el Random Forest frente a la línea base, el consumo real frente al predicho y el rendimiento con 1 núcleo frente a todos (se llena con `dashboard/dist/modelo.js`, que genera el notebook). El consumo estimado suma, para cada fila de la fuente, el consumo promedio multiplicado por la cantidad de suministros. La suma de suministros por mes incluye observaciones repetidas de un mismo suministro a lo largo del tiempo.

Para regenerar `dashboard/dist/datos.js` con Python 3.11 o posterior y Java 17 o 21:

```sh
python -m pip install -r requirements.txt
python consumo.py
```

Usa `python consumo.py --csv "ruta/al/reporte.csv"` para procesar una copia local. Cuando Osinergmin publique otro corte, revisa el esquema y el período antes de actualizar la huella y los límites en `consumo.py` y en la celda de descarga del Paso 1 del notebook. El dashboard muestra el corte indicado por el resumen publicado.


## Verificación y resultados automáticos

El workflow `Verificar notebook completo` (ejecución manual desde la pestaña Actions) corre el notebook de principio a fin en un entorno limpio y comprueba las salidas. `resultados.json` y `modelo.js` quedan como artefacto descargable de esa ejecución. Para actualizar `resultados/` y `dashboard/dist/modelo.js`, copia ahí esos archivos.

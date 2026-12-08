"""Genera datos/precios.xlsx a partir de datos/precios.csv.
Uso (desde la raíz del repo):  python3 datos/generar_excel.py
"""
import csv
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

here = Path(__file__).resolve().parent
rows = list(csv.DictReader(open(here / 'precios.csv', encoding='utf-8')))

cols = [  # (columna csv, título, ancho, formato)
    ('en_uso', 'En uso', 8, None),
    ('proveedor', 'Proveedor', 11, None),
    ('item_id', 'Código app', 24, None),
    ('descripcion', 'Descripción (app)', 40, None),
    ('nombre_proveedor', 'Nombre en la web del proveedor', 50, None),
    ('acabado', 'Acabado', 15, None),
    ('se_vende_por', 'Se vende por', 12, None),
    ('unidades_por_pack', 'Unid./pack', 10, '0'),
    ('precio', 'Precio (pack/unidad/m)', 16, '"$" #,##0.00'),
    ('precio_unitario', 'Precio unitario', 15, '"$" #,##0.00'),
    ('unidad_precio', 'Por', 7, None),
    ('moneda', 'Moneda', 8, None),
    ('fecha', 'Fecha', 11, None),
    ('estado', 'Estado', 11, None),
    ('stock', 'Stock (web)', 10, '0'),
    ('url', 'Link', 50, None),
    ('imagen_url', 'Imagen', 30, None),
    ('notas', 'Notas', 60, None),
    ('ref_precio_lista', 'Ref. precio lista', 15, '"$" #,##0.00'),
    ('ref_precio_transferencia', 'Ref. precio transf.', 15, '"$" #,##0.00'),
]
num = {'stock', 'unidades_por_pack', 'precio', 'precio_unitario', 'ref_precio_lista', 'ref_precio_transferencia'}

wb = Workbook()
ws = wb.active
ws.title = 'Precios'
ws.append([c[1] for c in cols])
for cell in ws[1]:
    cell.font = Font(bold=True, color='FFFFFF')
    cell.fill = PatternFill('solid', fgColor='374151')
    cell.alignment = Alignment(vertical='center', wrap_text=True)
for r in rows:
    vals = []
    for key, *_ in cols:
        v = r.get(key, '')
        vals.append(float(v) if key in num and v != '' else v)
    ws.append(vals)
    for key in ('url', 'imagen_url'):
        link = ws.cell(row=ws.max_row, column=[c[0] for c in cols].index(key) + 1)
        if link.value:
            link.hyperlink = link.value
            link.style = 'Hyperlink'
            if key == 'imagen_url':
                link.value = 'ver imagen'
for i, (_, _, width, fmt) in enumerate(cols, start=1):
    ws.column_dimensions[get_column_letter(i)].width = width
    if fmt:
        for row in ws.iter_rows(min_row=2, min_col=i, max_col=i):
            row[0].number_format = fmt
ws.freeze_panes = 'C2'
ws.auto_filter.ref = ws.dimensions
wb.save(here / 'precios.xlsx')
print(f'{len(rows)} filas -> {here / "precios.xlsx"}')

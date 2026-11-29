import { api } from '../api.js';
import { campo, h, modal, numero } from '../ui.js';

// Formulario de producto (crear / editar). Solo lo ve el ADMINISTRADOR.
export async function formularioProducto(producto = null) {
  const { categorias } = await api.categorias();
  const p = producto ?? {};
  const contenido = h('div', { class: 'rejilla-form' },
    campo('Código', h('input', {
      name: 'codigo', required: true, maxlength: 20, pattern: '[A-Za-z0-9-]{3,20}', value: p.codigo ?? '',
      disabled: Boolean(producto), placeholder: 'TOR-010', autocapitalize: 'characters',
    }), producto ? 'El código identifica la referencia y no se modifica.' : 'Único. Letras, números y guiones.'),
    campo('Nombre comercial', h('input', { name: 'nombre', required: true, maxlength: 120, value: p.nombre ?? '' })),
    campo('Categoría', h('select', { name: 'categoria_id', required: true },
      h('option', { value: '' }, 'Seleccione…'),
      categorias.map((c) => h('option', { value: c.id, selected: c.id === p.categoria_id }, c.nombre)))),
    campo('Medida', h('input', { name: 'medida', required: true, maxlength: 40, value: p.medida ?? '', placeholder: 'M6 × 20 mm' })),
    campo('Material', h('input', { name: 'material', required: true, maxlength: 40, value: p.material ?? '', placeholder: 'Acero galvanizado' })),
    campo('Unidad de medida', h('select', { name: 'unidad_medida', required: true },
      ['UNIDAD', 'CAJA', 'PAQUETE'].map((u) => h('option', { value: u, selected: u === p.unidad_medida }, u[0] + u.slice(1).toLowerCase())))),
    campo('Precio de compra', h('input', { name: 'precio_compra', type: 'number', min: 0, step: '0.01', required: true, value: p.precio_compra ?? '' })),
    campo('Precio de venta', h('input', { name: 'precio_venta', type: 'number', min: 0, step: '0.01', required: true, value: p.precio_venta ?? '' })),
    campo('Stock mínimo', h('input', { name: 'stock_minimo', type: 'number', min: 0, step: 1, required: true, value: p.stock_minimo ?? '' }),
      'Por debajo de este valor se genera alerta.'),
    producto ? null : h('p', { class: 'nota' }, 'La referencia se crea con existencia 0. El stock se carga con una ENTRADA justificada.'));

  return modal(producto ? `Editar ${producto.codigo}` : 'Nueva referencia', contenido, {
    textoBoton: producto ? 'Guardar cambios' : 'Crear referencia',
    alEnviar: async (datos) => {
      const cuerpo = {
        nombre: datos.get('nombre'),
        categoria_id: Number(datos.get('categoria_id')),
        medida: datos.get('medida'),
        material: datos.get('material'),
        unidad_medida: datos.get('unidad_medida'),
        precio_compra: Number(datos.get('precio_compra')),
        precio_venta: Number(datos.get('precio_venta')),
        stock_minimo: Number(datos.get('stock_minimo')),
      };
      if (producto) return (await api.editarProducto(producto.id, cuerpo)).producto;
      return (await api.crearProducto({ ...cuerpo, codigo: datos.get('codigo') })).producto;
    },
  });
}

// Formulario de entrada o salida para un producto concreto.
export function formularioMovimiento(producto, tipo) {
  const entrada = tipo === 'ENTRADA';
  const cantidad = h('input', {
    name: 'cantidad', type: 'number', inputmode: 'numeric', min: 1, step: 1, required: true,
    max: entrada ? 1000000 : producto.existencia,
  });
  const vista = h('p', { class: 'nota' }, `Existencia actual: ${numero(producto.existencia)}`);
  cantidad.addEventListener('input', () => {
    const n = Number(cantidad.value);
    if (!Number.isInteger(n) || n <= 0) {
      vista.textContent = `Existencia actual: ${numero(producto.existencia)}`;
      return;
    }
    const resultado = entrada ? producto.existencia + n : producto.existencia - n;
    vista.textContent = `Existencia: ${numero(producto.existencia)} → ${numero(resultado)}`;
    vista.classList.toggle('negativo', resultado < 0);
  });

  const contenido = h('div', {},
    h('p', {}, h('code', {}, producto.codigo), ' ', producto.nombre),
    campo('Cantidad', cantidad, entrada ? null : 'No puede superar la existencia disponible.'),
    vista,
    campo('Justificación', h('textarea', {
      name: 'justificacion', required: true, minlength: 5, maxlength: 300, rows: 2,
      placeholder: entrada ? 'Ej.: Compra a proveedor, factura 1234' : 'Ej.: Venta mostrador, remisión 567',
    })));

  return modal(entrada ? 'Registrar entrada' : 'Registrar salida', contenido, {
    textoBoton: entrada ? 'Registrar entrada' : 'Registrar salida',
    alEnviar: async (datos) => (await api.registrarMovimiento({
      producto_id: producto.id,
      tipo,
      cantidad: Number(datos.get('cantidad')),
      justificacion: datos.get('justificacion'),
    })).movimiento,
  });
}

// Error con código HTTP y mensaje pensado para mostrarse al usuario.
export class ErrorHttp extends Error {
  constructor(estado, mensaje, codigo = undefined) {
    super(mensaje);
    this.estado = estado;
    this.codigo = codigo;
  }
}

export const noEncontrado = (que) => new ErrorHttp(404, `${que} no encontrado`, 'NO_ENCONTRADO');
export const invalido = (mensaje) => new ErrorHttp(422, mensaje, 'DATOS_INVALIDOS');

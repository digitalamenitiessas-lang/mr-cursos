// Precio vigente en pesos. Con descuento_hasta vencido se cobra el precio de lista y el descuento desaparece.
// Todo lo que muestra o cobra un precio usa estas expresiones: el navegador nunca decide el monto.

const vencido = (a: string) =>
  `(${a}.descuento_hasta is not null and now() >= ${a}.descuento_hasta and ${a}.precio_lista_ars_centavos > ${a}.precio_ars_centavos)`;

/** Lo que se cobra hoy en pesos. */
export const PRECIO_ARS = (a: string) =>
  `(case when ${vencido(a)} then ${a}.precio_lista_ars_centavos else ${a}.precio_ars_centavos end)`;

/** El precio «antes» (tachado): 0 cuando el descuento venció. */
export const PRECIO_LISTA = (a: string) => `(case when ${vencido(a)} then 0 else ${a}.precio_lista_ars_centavos end)`;

/** Hasta cuándo dura el descuento, solo mientras está vigente. */
export const DESCUENTO_HASTA = (a: string) =>
  `(case when not ${vencido(a)} and ${a}.precio_lista_ars_centavos > ${a}.precio_ars_centavos then ${a}.descuento_hasta end)`;

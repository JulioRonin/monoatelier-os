/**
 * Prepara una foto del teléfono para subirla: la reduce a 2000 px y la vuelve
 * a guardar. De paso se le quita la ubicación GPS que traen las fotos, que el
 * cliente no tiene por qué recibir.
 */
export async function prepararFoto(archivo: File, lado = 2000): Promise<{ blob: Blob; ext: 'webp' | 'jpg' }> {
    let mapa: ImageBitmap;
    try {
        mapa = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
    } catch {
        throw new Error(`"${archivo.name}" no se pudo leer. Usa JPG, PNG o WebP.`);
    }
    const k = Math.min(1, lado / Math.max(mapa.width, mapa.height));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(mapa.width * k);
    lienzo.height = Math.round(mapa.height * k);
    lienzo.getContext('2d')!.drawImage(mapa, 0, 0, lienzo.width, lienzo.height);
    mapa.close();
    const guardar = (tipo: string) => new Promise<Blob | null>(r => lienzo.toBlob(r, tipo, 0.84));
    // Safari ignora 'image/webp' y entrega PNG: ahí conviene JPEG
    let blob = await guardar('image/webp');
    if (blob?.type === 'image/webp') return { blob, ext: 'webp' };
    blob = await guardar('image/jpeg');
    if (!blob) throw new Error(`"${archivo.name}" no se pudo preparar.`);
    return { blob, ext: 'jpg' };
}

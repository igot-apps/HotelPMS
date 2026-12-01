// Shrinks a chosen photo in the browser to a JPEG of at most 350 KB before it is saved.
export const MAX_COMPRESSED_IMAGE_BYTES = 350 * 1024;

export function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error(`${file.name} is not an image.`));
    if (file.size > 15 * 1024 * 1024) return reject(new Error(`${file.name} is larger than 15 MB. Choose a smaller photo.`));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error(`Could not open ${file.name}.`));
      image.onload = async () => {
        const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);

        for (let quality = 0.82; quality >= 0.48; quality -= 0.08) {
          const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', quality));
          if (blob && blob.size <= MAX_COMPRESSED_IMAGE_BYTES) {
            const compressedReader = new FileReader();
            compressedReader.onerror = () => reject(new Error(`Could not prepare ${file.name}.`));
            compressedReader.onload = () => resolve(compressedReader.result);
            compressedReader.readAsDataURL(blob);
            return;
          }
        }
        reject(new Error(`${file.name} could not be compressed below 350 KB. Choose a smaller photo.`));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

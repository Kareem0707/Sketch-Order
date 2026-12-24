// STEP 4: canvas logo-luminance sampling, dynamic-imported only
// when a merchant custom logo needs a contrast plate.
const logoLuminanceCache = new Map<string, Promise<number | null>>();

export function sampleLogoLuminance(url: string): Promise<number | null> {
  const cached = logoLuminanceCache.get(url);
  if (cached) return cached;
  const promise = new Promise<number | null>((resolve) => {
    const img = new Image();
    if (!url.startsWith('blob:') && !url.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);
        let weighted = 0;
        let alphaTotal = 0;
        for (let i = 0; i < data.length; i += 4) {
          const alpha = (data[i + 3] ?? 0) / 255;
          if (alpha < 0.08) continue;
          const lum =
            (0.2126 * (data[i] ?? 0) + 0.7152 * (data[i + 1] ?? 0) + 0.0722 * (data[i + 2] ?? 0)) / 255;
          weighted += lum * alpha;
          alphaTotal += alpha;
        }
        resolve(alphaTotal > 0 ? weighted / alphaTotal : null);
      } catch {
        resolve(null); // tainted canvas (CORS): no plate, host bg stands
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  logoLuminanceCache.set(url, promise);
  return promise;
}


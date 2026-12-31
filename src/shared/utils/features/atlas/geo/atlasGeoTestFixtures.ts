export const vp = { width: 800, height: 600 };

export const close = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

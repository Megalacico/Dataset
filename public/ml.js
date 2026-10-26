"use strict";
// Algoritmos de machine learning sin dependencias (se ejecutan en el navegador).
// Todas las funciones reciben matrices como arreglos de filas: X = [[x1, x2, ...], ...].

/* ---------- Utilidades ---------- */
// Generador pseudoaleatorio con semilla: mismos datos => mismos resultados.
function rngSemilla(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function barajar(n, rnd) {
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}
// Divide índices en entrenamiento/prueba (por defecto 70/30).
function dividir(n, propPrueba = 0.3, semilla = 42) {
  const idx = barajar(n, rngSemilla(semilla));
  const nPrueba = n >= 10 ? Math.round(n * propPrueba) : 0; // con muy pocos datos se usa todo para entrenar
  return { prueba: idx.slice(0, nPrueba), entreno: idx.slice(nPrueba) };
}
// Validación cruzada: k particiones disjuntas; cada una es la prueba de una vuelta y el resto, el entrenamiento.
function particionesK(n, k = 5, semilla = 42) {
  if (n < k) throw new Error(`Se necesitan al menos ${k} filas para ${k} particiones.`);
  const idx = barajar(n, rngSemilla(semilla));
  return Array.from({ length: k }, (_, f) => {
    const ini = Math.round((f * n) / k), fin = Math.round(((f + 1) * n) / k);
    return { prueba: idx.slice(ini, fin), entreno: [...idx.slice(0, ini), ...idx.slice(fin)] };
  });
}
// Resuelve A·x = b por eliminación gaussiana con pivoteo parcial.
function resolver(A, b) {
  const n = A.length, M = A.map((f, i) => [...f, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let f = c + 1; f < n; f++) if (Math.abs(M[f][c]) > Math.abs(M[p][c])) p = f;
    if (Math.abs(M[p][c]) < 1e-12) throw new Error("Las variables son redundantes (colineales). Quita alguna.");
    [M[c], M[p]] = [M[p], M[c]];
    for (let f = c + 1; f < n; f++) {
      const k = M[f][c] / M[c][c];
      for (let j = c; j <= n; j++) M[f][j] -= k * M[c][j];
    }
  }
  const x = Array(n).fill(0);
  for (let f = n - 1; f >= 0; f--) {
    let s = M[f][n];
    for (let j = f + 1; j < n; j++) s -= M[f][j] * x[j];
    x[f] = s / M[f][f];
  }
  return x;
}

/* ---------- Regresión lineal (mínimos cuadrados) ---------- */
function regresionLineal(X, y) {
  const n = X.length, p = X[0].length + 1;
  if (n <= p) throw new Error(`Se necesitan más de ${p} filas completas para ${p - 1} variable(s).`);
  // Ecuaciones normales: (XᵀX)·b = Xᵀy, con columna de 1 para el intercepto
  const XtX = Array.from({ length: p }, () => Array(p).fill(0)), Xty = Array(p).fill(0);
  for (let i = 0; i < n; i++) {
    const fila = [1, ...X[i]];
    for (let a = 0; a < p; a++) {
      Xty[a] += fila[a] * y[i];
      for (let b = 0; b < p; b++) XtX[a][b] += fila[a] * fila[b];
    }
  }
  const coef = resolver(XtX, Xty);
  const predecir = (x) => coef[0] + x.reduce((s, v, j) => s + v * coef[j + 1], 0);
  const pred = X.map(predecir);
  const media = y.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0, ssTot = 0, abs = 0;
  for (let i = 0; i < n; i++) { const e = y[i] - pred[i]; ssRes += e * e; ssTot += (y[i] - media) ** 2; abs += Math.abs(e); }
  return { intercepto: coef[0], pesos: coef.slice(1), pred, r2: ssTot ? 1 - ssRes / ssTot : NaN, mae: abs / n, rmse: Math.sqrt(ssRes / n), predecir };
}

/* ---------- K-means (con inicialización k-means++) ---------- */
function estandarizar(X) {
  const d = X[0].length, n = X.length;
  const medias = Array(d).fill(0), desv = Array(d).fill(0);
  X.forEach((f) => f.forEach((v, j) => (medias[j] += v / n)));
  X.forEach((f) => f.forEach((v, j) => (desv[j] += (v - medias[j]) ** 2 / n)));
  for (let j = 0; j < d; j++) desv[j] = Math.sqrt(desv[j]) || 1;
  return { Z: X.map((f) => f.map((v, j) => (v - medias[j]) / desv[j])), medias, desv };
}
const dist2 = (a, b) => a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0);
function kmeans(X, k, semilla = 7, maxIter = 100) {
  const n = X.length;
  if (k < 2) throw new Error("k debe ser al menos 2.");
  if (n < k) throw new Error(`Hay ${n} filas completas; se necesitan al menos ${k}.`);
  const { Z } = estandarizar(X); // misma escala para todas las variables
  const rnd = rngSemilla(semilla);
  const centros = [Z[Math.floor(rnd() * n)]];
  while (centros.length < k) {
    const d = Z.map((z) => Math.min(...centros.map((c) => dist2(z, c))));
    const total = d.reduce((a, b) => a + b, 0);
    let r = rnd() * total, i = 0;
    while (i < n - 1 && (r -= d[i]) > 0) i++;
    centros.push(Z[i]);
  }
  let grupos = Array(n).fill(-1), iter = 0;
  for (; iter < maxIter; iter++) {
    let cambios = 0;
    for (let i = 0; i < n; i++) {
      let mejor = 0, md = Infinity;
      centros.forEach((c, g) => { const dd = dist2(Z[i], c); if (dd < md) { md = dd; mejor = g; } });
      if (grupos[i] !== mejor) { grupos[i] = mejor; cambios++; }
    }
    for (let g = 0; g < k; g++) {
      const miembros = Z.filter((_, i) => grupos[i] === g);
      if (miembros.length) centros[g] = miembros[0].map((_, j) => miembros.reduce((s, m) => s + m[j], 0) / miembros.length);
    }
    if (!cambios) break;
  }
  const inercia = Z.reduce((s, z, i) => s + dist2(z, centros[grupos[i]]), 0);
  // Centros y tamaños en la escala original
  const resumen = Array.from({ length: k }, (_, g) => {
    const m = X.filter((_, i) => grupos[i] === g);
    return { tam: m.length, medias: X[0].map((_, j) => (m.length ? m.reduce((s, f) => s + f[j], 0) / m.length : NaN)) };
  });
  return { grupos, resumen, inercia, iteraciones: iter + 1 };
}

/* ---------- Impureza: Gini y entropía ---------- */
function conteos(etiquetas) {
  const c = new Map();
  etiquetas.forEach((e) => c.set(e, (c.get(e) || 0) + 1));
  return c;
}
function gini(etiquetas) {
  let s = 1;
  conteos(etiquetas).forEach((v) => (s -= (v / etiquetas.length) ** 2));
  return s;
}
// Entropía de Shannon en bits: H = −Σ p·log2(p)
function entropiaDeConteos(c, n) {
  let h = 0;
  c.forEach((v) => { if (v > 0) { const p = v / n; h -= p * Math.log2(p); } });
  return h;
}
const entropia = (etiquetas) => entropiaDeConteos(conteos(etiquetas), etiquetas.length);
// Ganancia de información de una variable respecto a la etiqueta y.
// Numérica: mejor corte binario (x ≤ umbral). Categórica: una rama por categoría.
function gananciaInformacion(valores, y, numerica) {
  const n = y.length, h = entropia(y);
  if (!n) return { entropia: NaN, condicional: NaN, ganancia: NaN };
  if (!numerica) {
    const grupos = new Map();
    valores.forEach((v, i) => { if (!grupos.has(v)) grupos.set(v, []); grupos.get(v).push(y[i]); });
    let hc = 0;
    grupos.forEach((g) => (hc += (g.length / n) * entropia(g)));
    return { entropia: h, condicional: hc, ganancia: h - hc, ramas: grupos.size };
  }
  // Recorre los valores ordenados una sola vez, pasando filas de la derecha a la izquierda
  const orden = valores.map((_, i) => i).sort((a, b) => valores[a] - valores[b]);
  const izq = new Map(), der = conteos(y);
  let mejor = { condicional: h, umbral: NaN };
  for (let k = 0; k < n - 1; k++) {
    const e = y[orden[k]];
    izq.set(e, (izq.get(e) || 0) + 1); der.set(e, der.get(e) - 1);
    const a = valores[orden[k]], b = valores[orden[k + 1]];
    if (a === b) continue;
    const ni = k + 1, nd = n - ni;
    const hc = (ni / n) * entropiaDeConteos(izq, ni) + (nd / n) * entropiaDeConteos(der, nd);
    if (hc < mejor.condicional - 1e-12) mejor = { condicional: hc, umbral: (a + b) / 2 };
  }
  return { entropia: h, condicional: mejor.condicional, ganancia: h - mejor.condicional, umbral: mejor.umbral };
}
function mayoritaria(etiquetas) {
  let mejor, max = 0;
  conteos(etiquetas).forEach((v, e) => { if (v > max) { max = v; mejor = e; } });
  return mejor;
}

/* ---------- Árbol de decisión (CART, criterio Gini o entropía) ---------- */
function arbolDecision(X, y, { profundidad = 4, minHoja = 2, criterio = "gini" } = {}) {
  const impureza = criterio === "entropia" ? entropia : gini;
  const construir = (idx, nivel) => {
    const ys = idx.map((i) => y[i]), g = impureza(ys);
    const hoja = { hoja: true, clase: mayoritaria(ys), n: idx.length };
    if (nivel >= profundidad || idx.length < 2 * minHoja || g === 0) return hoja;
    let mejor = null;
    for (let j = 0; j < X[0].length; j++) {
      const valores = [...new Set(idx.map((i) => X[i][j]))].sort((a, b) => a - b);
      // Umbrales candidatos: puntos medios (máx. ~40 para que sea rápido)
      const paso = Math.max(1, Math.floor(valores.length / 40));
      for (let v = paso; v < valores.length; v += paso) {
        const umbral = (valores[v - 1] + valores[v]) / 2;
        const izq = [], der = [];
        idx.forEach((i) => (X[i][j] <= umbral ? izq : der).push(i));
        if (izq.length < minHoja || der.length < minHoja) continue;
        const imp = (izq.length * impureza(izq.map((i) => y[i])) + der.length * impureza(der.map((i) => y[i]))) / idx.length;
        if (!mejor || imp < mejor.imp) mejor = { j, umbral, izq, der, imp };
      }
    }
    if (!mejor || mejor.imp >= g) return hoja;
    return { hoja: false, j: mejor.j, umbral: mejor.umbral, n: idx.length,
      izq: construir(mejor.izq, nivel + 1), der: construir(mejor.der, nivel + 1) };
  };
  const raiz = construir(X.map((_, i) => i), 0);
  const predecir = (x) => { let nodo = raiz; while (!nodo.hoja) nodo = x[nodo.j] <= nodo.umbral ? nodo.izq : nodo.der; return nodo.clase; };
  return { raiz, predecir, criterio };
}
// Convierte el árbol en reglas legibles "SI ... ENTONCES ...".
// dummies[j] = { col, valor } cuando la variable j viene de una codificación one-hot.
function reglasArbol(raiz, nombres, fmt, dummies = []) {
  const out = [];
  const cond = (j, umbral, izq) => {
    const d = dummies[j];
    if (d && umbral > 0 && umbral < 1) return `${d.col} ${izq ? "≠" : "="} ${d.valor}`;
    return `${nombres[j]} ${izq ? "≤" : ">"} ${fmt(umbral)}`;
  };
  const recorrer = (nodo, conds) => {
    if (nodo.hoja) { out.push(`SI ${conds.length ? conds.join(" Y ") : "(siempre)"} ENTONCES ${nodo.clase}  [${nodo.n} filas]`); return; }
    recorrer(nodo.izq, [...conds, cond(nodo.j, nodo.umbral, true)]);
    recorrer(nodo.der, [...conds, cond(nodo.j, nodo.umbral, false)]);
  };
  recorrer(raiz, []);
  return out;
}

/* ---------- Evaluación ---------- */
const ordenarClases = (a, b) => String(a).localeCompare(String(b), "es", { numeric: true });
// Matriz de confusión (filas = real, columnas = predicho) y métricas por clase.
// Precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = media armónica; valen 0 si el denominador es 0.
function matrizConfusion(reales, predichas) {
  const clases = [...new Set([...reales, ...predichas])].sort(ordenarClases);
  const pos = new Map(clases.map((c, i) => [c, i]));
  const m = clases.map(() => clases.map(() => 0));
  reales.forEach((r, i) => m[pos.get(r)][pos.get(predichas[i])]++);
  const porClase = clases.map((c, k) => {
    const tp = m[k][k], soporte = m[k].reduce((a, b) => a + b, 0), predichos = m.reduce((a, f) => a + f[k], 0);
    const precision = predichos ? tp / predichos : 0, recall = soporte ? tp / soporte : 0;
    return { clase: c, precision, recall, f1: precision + recall ? (2 * precision * recall) / (precision + recall) : 0, soporte };
  });
  const promedio = (peso) => {
    const tot = porClase.reduce((a, c) => a + peso(c), 0) || 1;
    const r = { precision: 0, recall: 0, f1: 0 };
    porClase.forEach((c) => ["precision", "recall", "f1"].forEach((k) => (r[k] += (c[k] * peso(c)) / tot)));
    return r;
  };
  // El promedio macro solo cuenta las clases que aparecen en los datos reales
  const macro = promedio((c) => (c.soporte > 0 ? 1 : 0)), ponderado = promedio((c) => c.soporte);
  const aciertos = clases.reduce((a, _, k) => a + m[k][k], 0);
  return { clases, m, exactitud: reales.length ? aciertos / reales.length : NaN, porClase, macro, ponderado };
}
function metricasRegresion(reales, pred) {
  const n = reales.length;
  if (!n) return { r2: NaN, mae: NaN, rmse: NaN, n: 0 };
  const media = reales.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0, ssTot = 0, abs = 0;
  for (let i = 0; i < n; i++) { const e = reales[i] - pred[i]; ssRes += e * e; ssTot += (reales[i] - media) ** 2; abs += Math.abs(e); }
  return { r2: ssTot ? 1 - ssRes / ssTot : NaN, mae: abs / n, rmse: Math.sqrt(ssRes / n), n };
}

/* ---------- Naive Bayes ---------- */
// Variables 0/1 (p. ej. one-hot) → Bernoulli con suavizado de Laplace; el resto → Gaussiana.
function naiveBayes(X, y, { alfa = 1 } = {}) {
  const n = X.length;
  if (!n) throw new Error("No hay filas para entrenar.");
  const d = X[0].length;
  const clases = [...new Set(y)].sort(ordenarClases);
  const binaria = Array.from({ length: d }, (_, j) => X.every((f) => f[j] === 0 || f[j] === 1));
  // Varianza mínima (como scikit-learn) para no dividir entre 0 si una variable es constante en una clase
  let maxVar = 0;
  for (let j = 0; j < d; j++) {
    const m = X.reduce((s, f) => s + f[j], 0) / n;
    maxVar = Math.max(maxVar, X.reduce((s, f) => s + (f[j] - m) ** 2, 0) / n);
  }
  const eps = 1e-9 * (maxVar || 1);
  const porClase = clases.map((c) => {
    const filas = X.filter((_, i) => y[i] === c), nc = filas.length;
    const medias = Array(d).fill(0), varianzas = Array(d).fill(0), probUno = Array(d).fill(NaN);
    for (let j = 0; j < d; j++) {
      medias[j] = filas.reduce((s, f) => s + f[j], 0) / nc;
      varianzas[j] = filas.reduce((s, f) => s + (f[j] - medias[j]) ** 2, 0) / nc + eps;
      if (binaria[j]) probUno[j] = (filas.reduce((s, f) => s + f[j], 0) + alfa) / (nc + 2 * alfa);
    }
    return { clase: c, n: nc, prior: nc / n, medias, varianzas, probUno };
  });
  const logPosterior = (x) => porClase.map((pc) => {
    let s = Math.log(pc.prior);
    for (let j = 0; j < d; j++) {
      if (binaria[j]) s += Math.log(x[j] >= 0.5 ? pc.probUno[j] : 1 - pc.probUno[j]);
      else s += -0.5 * Math.log(2 * Math.PI * pc.varianzas[j]) - (x[j] - pc.medias[j]) ** 2 / (2 * pc.varianzas[j]);
    }
    return s;
  });
  // Probabilidad de cada clase (softmax de los logaritmos, estable numéricamente)
  const probabilidades = (x) => {
    const lp = logPosterior(x), m = Math.max(...lp), e = lp.map((v) => Math.exp(v - m)), t = e.reduce((a, b) => a + b, 0);
    return e.map((v) => v / t);
  };
  const predecir = (x) => {
    const lp = logPosterior(x);
    let k = 0;
    for (let i = 1; i < lp.length; i++) if (lp[i] > lp[k]) k = i;
    return clases[k];
  };
  return { clases, porClase, binaria, predecir, probabilidades };
}

/* ---------- PCA (análisis de componentes principales) ---------- */
// Autovalores y autovectores de una matriz simétrica (método de Jacobi), de mayor a menor.
function autovaloresSimetrica(A, maxBarridos = 100) {
  const n = A.length, a = A.map((f) => [...f]);
  const v = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let barrido = 0; barrido < maxBarridos; barrido++) {
    let fuera = 0, diag = 0;
    for (let p = 0; p < n; p++) { diag += a[p][p] ** 2; for (let q = p + 1; q < n; q++) fuera += a[p][q] ** 2; }
    if (fuera <= 1e-30 * (diag || 1)) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (a[p][q] === 0) continue;
      // Rotación que anula a[p][q]
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < n; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < n; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  return a.map((f, i) => ({ valor: f[i], vector: v.map((fila) => fila[i]) })).sort((x, y) => y.valor - x.valor);
}
// estandarizar = true usa la matriz de correlación (variables en distinta escala); false, la de covarianza.
function pca(X, { estandarizar = true } = {}) {
  const n = X.length;
  if (n < 3) throw new Error("Se necesitan al menos 3 filas completas.");
  const d = X[0].length;
  if (d < 2) throw new Error("Elige al menos dos variables.");
  const medias = Array(d).fill(0), desv = Array(d).fill(1);
  X.forEach((f) => f.forEach((v, j) => (medias[j] += v / n)));
  if (estandarizar) for (let j = 0; j < d; j++) desv[j] = Math.sqrt(X.reduce((s, f) => s + (f[j] - medias[j]) ** 2, 0) / (n - 1)) || 1;
  const Z = X.map((f) => f.map((v, j) => (v - medias[j]) / desv[j]));
  const S = Array.from({ length: d }, () => Array(d).fill(0));
  Z.forEach((z) => { for (let a = 0; a < d; a++) for (let b = a; b < d; b++) S[a][b] += (z[a] * z[b]) / (n - 1); });
  for (let a = 0; a < d; a++) for (let b = 0; b < a; b++) S[a][b] = S[b][a];
  const eig = autovaloresSimetrica(S).map((e) => {
    // Signo fijo: la carga de mayor valor absoluto es positiva (resultado reproducible)
    let k = 0;
    e.vector.forEach((v, j) => { if (Math.abs(v) > Math.abs(e.vector[k])) k = j; });
    return { valor: Math.max(0, e.valor), vector: e.vector[k] < 0 ? e.vector.map((v) => -v) : e.vector };
  });
  const total = eig.reduce((s, e) => s + e.valor, 0) || 1;
  let acum = 0;
  const explicada = eig.map((e) => e.valor / total), acumulada = explicada.map((v) => (acum += v));
  const puntajes = Z.map((z) => eig.map((e) => e.vector.reduce((s, w, j) => s + w * z[j], 0)));
  // Proyecta filas nuevas (p. ej. de prueba) con las medias, escalas y componentes aprendidas aquí
  const proyectar = (x, k = d) => eig.slice(0, k).map((e) => e.vector.reduce((s, w, j) => s + (w * (x[j] - medias[j])) / desv[j], 0));
  return { autovalores: eig.map((e) => e.valor), componentes: eig.map((e) => e.vector), explicada, acumulada, puntajes, medias, desv, proyectar };
}

/* ---------- Codificación one-hot ---------- */
// Una columna 0/1 por categoría. quitarPrimera deja la primera como referencia (evita colinealidad en regresión).
function codificarOneHot(valores, { quitarPrimera = false } = {}) {
  const categorias = [...new Set(valores)].sort(ordenarClases);
  const usadas = quitarPrimera ? categorias.slice(1) : categorias;
  return { categorias, usadas, referencia: quitarPrimera ? categorias[0] : null, codificar: (v) => usadas.map((c) => (c === v ? 1 : 0)) };
}

/* ---------- Estadística: diagrama de caja y prueba de correlación ---------- */
function cuantilOrdenado(ord, q) {
  const pos = (ord.length - 1) * q, b = Math.floor(pos), r = pos - b;
  return ord[b + 1] !== undefined ? ord[b] + r * (ord[b + 1] - ord[b]) : ord[b];
}
// Cuartiles, bigotes (último valor dentro de 1,5·IQR) y atípicos
function resumenCaja(valores) {
  const ord = Float64Array.from(valores).sort(), n = ord.length;
  if (!n) return null;
  const q1 = cuantilOrdenado(ord, 0.25), mediana = cuantilOrdenado(ord, 0.5), q3 = cuantilOrdenado(ord, 0.75), iqr = q3 - q1;
  const li = q1 - 1.5 * iqr, ls = q3 + 1.5 * iqr;
  let inf = Infinity, sup = -Infinity;
  const atipicos = [];
  for (const v of ord) { if (v < li || v > ls) atipicos.push(v); else { if (v < inf) inf = v; if (v > sup) sup = v; } }
  return { n, min: ord[0], q1, mediana, q3, max: ord[n - 1], bigoteInf: inf, bigoteSup: sup, atipicos };
}
// ln Γ(z) por la aproximación de Lanczos
function lnGamma(z) {
  const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1;
  let x = 0.99999999999980993;
  g.forEach((c, i) => (x += c / (z + i + 1)));
  const t = z + g.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
// Función beta incompleta regularizada I_x(a, b), por fracción continua (Lentz)
function betaIncompleta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - betaIncompleta(1 - x, b, a);
  const frente = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) / a;
  const diminuto = 1e-300;
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < diminuto) d = diminuto;
  d = 1 / d;
  let f = d;
  for (let m = 1; m <= 300; m++) {
    let delta = 1;
    for (const num of [(m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)), -((a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 + num * d; if (Math.abs(d) < diminuto) d = diminuto; d = 1 / d;
      c = 1 + num / c; if (Math.abs(c) < diminuto) c = diminuto;
      delta = d * c; f *= delta;
    }
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return frente * f;
}
// Valor p bilateral de la prueba t para H0: ρ = 0, con t = r·√((n−2)/(1−r²)) y n−2 grados de libertad.
function pValorPearson(r, n) {
  if (!Number.isFinite(r) || n < 3) return NaN;
  if (Math.abs(r) >= 1) return 0;
  const gl = n - 2, t2 = (r * r * gl) / (1 - r * r);
  return betaIncompleta(gl / (gl + t2), gl / 2, 0.5);
}

// Prueba de McNemar (binomial exacta, bilateral) para dos clasificadores evaluados en las mismas filas.
// b = filas que solo acierta A, c = filas que solo acierta B. H0: ambos tienen la misma tasa de error.
function mcnemar(aciertosA, aciertosB) {
  let b = 0, c = 0;
  aciertosA.forEach((a, i) => { if (a && !aciertosB[i]) b++; else if (!a && aciertosB[i]) c++; });
  const n = b + c;
  if (!n) return { b, c, p: 1 };
  const lnComb = (k) => lnGamma(n + 1) - lnGamma(k + 1) - lnGamma(n - k + 1);
  let cola = 0;
  for (let k = 0; k <= Math.min(b, c); k++) cola += Math.exp(lnComb(k) - n * Math.LN2);
  return { b, c, p: Math.min(1, 2 * cola) };
}

if (typeof module !== "undefined") module.exports = {
  rngSemilla, dividir, resolver, regresionLineal, estandarizar, kmeans, gini, entropia, gananciaInformacion, mayoritaria,
  arbolDecision, reglasArbol, matrizConfusion, metricasRegresion, naiveBayes, autovaloresSimetrica, pca, codificarOneHot,
  resumenCaja, betaIncompleta, pValorPearson, particionesK, mcnemar,
};

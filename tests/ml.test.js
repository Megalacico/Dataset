"use strict";
// Pruebas de public/ml.js. Ejecutar con: npm test  (o node --test tests/*.test.js)
const test = require("node:test");
const assert = require("node:assert/strict");
const ml = require("../public/ml.js");

const cerca = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, msg || `${a} ≠ ${b} (tol ${tol})`);

test("dividir: 70/30 reproducible y sin solapamiento", () => {
  const a = ml.dividir(100), b = ml.dividir(100);
  assert.deepEqual(a, b);
  assert.equal(a.prueba.length, 30);
  assert.equal(a.entreno.length, 70);
  assert.equal(new Set([...a.prueba, ...a.entreno]).size, 100);
  assert.equal(ml.dividir(9).prueba.length, 0); // con pocos datos todo es entrenamiento
});

test("regresión lineal recupera una recta exacta", () => {
  const X = [[1, 0], [2, 1], [3, 0], [4, 1], [5, 3]], y = X.map(([a, b]) => 2 + 3 * a - b);
  const m = ml.regresionLineal(X, y);
  cerca(m.intercepto, 2); cerca(m.pesos[0], 3); cerca(m.pesos[1], -1); cerca(m.r2, 1);
});

test("métricas de regresión", () => {
  const r = ml.metricasRegresion([1, 2, 3, 4], [1, 2, 3, 5]);
  cerca(r.mae, 0.25); cerca(r.rmse, 0.5); cerca(r.r2, 1 - 1 / 5);
});

test("Gini y entropía", () => {
  cerca(ml.gini(["a", "a", "b", "b"]), 0.5);
  cerca(ml.entropia(["a", "a", "b", "b"]), 1);
  cerca(ml.entropia(["a", "a", "a", "a"]), 0);
  cerca(ml.entropia(["a", "b", "c", "d"]), 2);
  cerca(ml.entropia(["si", "si", "si", "no"]), 0.8112781244591328);
});

test("ganancia de información: categórica (ejemplo clásico de 'jugar tenis')", () => {
  // Cielo vs Jugar, 14 filas: ganancia conocida = 0,2467 bits
  const cielo = ["sol", "sol", "nublado", "lluvia", "lluvia", "lluvia", "nublado", "sol", "sol", "lluvia", "sol", "nublado", "nublado", "lluvia"];
  const jugar = ["no", "no", "si", "si", "si", "no", "si", "no", "si", "si", "si", "si", "si", "no"];
  const g = ml.gananciaInformacion(cielo, jugar, false);
  cerca(g.entropia, 0.9402859586706311);
  cerca(g.ganancia, 0.2467498197744391);
  assert.equal(g.ramas, 3);
});

test("ganancia de información: numérica encuentra el mejor corte", () => {
  const x = [1, 2, 3, 10, 11, 12], y = ["a", "a", "a", "b", "b", "b"];
  const g = ml.gananciaInformacion(x, y, true);
  cerca(g.ganancia, 1); cerca(g.umbral, 6.5);
  // Una variable sin relación con la etiqueta no gana nada si es constante
  cerca(ml.gananciaInformacion([5, 5, 5, 5], ["a", "b", "a", "b"], true).ganancia, 0);
});

test("árbol de decisión con Gini y con entropía", () => {
  const X = [], y = [];
  for (let i = 0; i < 40; i++) { X.push([i, (i * 7) % 5]); y.push(i < 20 ? "bajo" : "alto"); }
  for (const criterio of ["gini", "entropia"]) {
    const m = ml.arbolDecision(X, y, { profundidad: 3, criterio });
    assert.equal(m.criterio, criterio);
    assert.equal(m.raiz.j, 0);
    cerca(m.raiz.umbral, 19.5);
    assert.ok(X.every((x, i) => m.predecir(x) === y[i]));
  }
});

test("reglas del árbol muestran variables one-hot como igualdades", () => {
  const X = [[1], [1], [1], [0], [0], [0]], y = ["x", "x", "x", "z", "z", "z"];
  const m = ml.arbolDecision(X, y, { profundidad: 1, minHoja: 1 });
  const reglas = ml.reglasArbol(m.raiz, ["color=rojo"], String, [{ col: "color", valor: "rojo" }]);
  assert.deepEqual(reglas.map((r) => r.split("  [")[0]), ["SI color ≠ rojo ENTONCES z", "SI color = rojo ENTONCES x"]);
});

test("matriz de confusión con precision, recall y F1 por clase", () => {
  const reales = ["a", "a", "a", "b", "b", "c"], pred = ["a", "a", "b", "b", "c", "c"];
  const cm = ml.matrizConfusion(reales, pred);
  assert.deepEqual(cm.clases, ["a", "b", "c"]);
  assert.deepEqual(cm.m, [[2, 1, 0], [0, 1, 1], [0, 0, 1]]);
  cerca(cm.exactitud, 4 / 6);
  const [a, b, c] = cm.porClase;
  cerca(a.precision, 1); cerca(a.recall, 2 / 3); cerca(a.f1, 0.8); assert.equal(a.soporte, 3);
  cerca(b.precision, 0.5); cerca(b.recall, 0.5); cerca(b.f1, 0.5);
  cerca(c.precision, 0.5); cerca(c.recall, 1); cerca(c.f1, 2 / 3);
  cerca(cm.macro.f1, (0.8 + 0.5 + 2 / 3) / 3);
  cerca(cm.ponderado.recall, cm.exactitud); // el recall ponderado siempre coincide con la exactitud
  // Una clase nunca predicha tiene precision 0 (no NaN)
  assert.equal(ml.matrizConfusion(["a", "b"], ["a", "a"]).porClase[1].precision, 0);
});

test("Naive Bayes gaussiano separa dos nubes", () => {
  const X = [], y = [];
  const rnd = ml.rngSemilla(3);
  for (let i = 0; i < 60; i++) { const g = i % 2; X.push([g * 5 + rnd(), g * -3 + rnd()]); y.push(g ? "B" : "A"); }
  const m = ml.naiveBayes(X, y);
  assert.deepEqual(m.clases, ["A", "B"]);
  cerca(m.porClase[0].prior, 0.5);
  assert.ok(X.every((x, i) => m.predecir(x) === y[i]));
  const p = m.probabilidades([5.5, -2.5]);
  cerca(p[0] + p[1], 1);
  assert.ok(p[1] > 0.99);
});

test("Naive Bayes usa Bernoulli con suavizado de Laplace en variables 0/1", () => {
  const X = [[1], [1], [1], [0], [0], [0], [0], [1]], y = ["s", "s", "s", "s", "n", "n", "n", "n"];
  const m = ml.naiveBayes(X, y);
  assert.deepEqual(m.binaria, [true]);
  const [n, s] = m.porClase; // orden alfabético: n, s
  cerca(s.probUno[0], (3 + 1) / (4 + 2));
  cerca(n.probUno[0], (1 + 1) / (4 + 2));
  assert.equal(m.predecir([1]), "s");
  assert.equal(m.predecir([0]), "n");
  // P(s | x=1) = (0,5·4/6) / (0,5·4/6 + 0,5·2/6) = 2/3
  cerca(m.probabilidades([1])[1], 2 / 3);
});

test("autovalores de una matriz simétrica", () => {
  const e = ml.autovaloresSimetrica([[2, 1], [1, 2]]);
  cerca(e[0].valor, 3); cerca(e[1].valor, 1);
  cerca(Math.abs(e[0].vector[0]), Math.SQRT1_2);
  const e3 = ml.autovaloresSimetrica([[4, 1, 2], [1, 3, 0], [2, 0, 5]]);
  cerca(e3.reduce((s, x) => s + x.valor, 0), 12); // traza
  // A·v = λ·v
  const A = [[4, 1, 2], [1, 3, 0], [2, 0, 5]];
  e3.forEach(({ valor, vector }) => A.forEach((f, i) => cerca(f.reduce((s, a, j) => s + a * vector[j], 0), valor * vector[i], 1e-9)));
});

test("PCA reproduce el ejemplo clásico (Lindsay Smith)", () => {
  const X = [[2.5, 2.4], [0.5, 0.7], [2.2, 2.9], [1.9, 2.2], [3.1, 3.0], [2.3, 2.7], [2, 1.6], [1, 1.1], [1.5, 1.6], [1.1, 0.9]];
  const p = ml.pca(X, { estandarizar: false });
  cerca(p.autovalores[0], 1.28402771, 1e-7);
  cerca(p.autovalores[1], 0.0490833989, 1e-9);
  cerca(p.componentes[0][0], 0.677873399, 1e-7);
  cerca(p.componentes[0][1], 0.735178656, 1e-7);
  cerca(p.acumulada[1], 1);
  cerca(p.puntajes[0][0], 0.827970186, 1e-7);
  // Con estandarización (matriz de correlación) la suma de autovalores es el nº de variables
  const q = ml.pca(X);
  cerca(q.autovalores[0] + q.autovalores[1], 2);
  // Componentes ortonormales
  cerca(q.componentes[0].reduce((s, v, j) => s + v * q.componentes[1][j], 0), 0);
  assert.throws(() => ml.pca([[1, 2], [3, 4]]), /3 filas/);
});

test("PCA proyecta filas nuevas igual que los puntajes de entrenamiento", () => {
  const X = [[2.5, 2.4, 1], [0.5, 0.7, 3], [2.2, 2.9, 2], [1.9, 2.2, 5], [3.1, 3.0, 1], [2.3, 2.7, 4]];
  const p = ml.pca(X);
  X.forEach((x, i) => p.proyectar(x).forEach((v, k) => cerca(v, p.puntajes[i][k], 1e-9)));
  assert.equal(p.proyectar(X[0], 2).length, 2);
});

test("one-hot con y sin categoría de referencia", () => {
  const oh = ml.codificarOneHot(["rojo", "azul", "verde", "azul"]);
  assert.deepEqual(oh.categorias, ["azul", "rojo", "verde"]);
  assert.deepEqual(oh.codificar("rojo"), [0, 1, 0]);
  const ref = ml.codificarOneHot(["rojo", "azul", "verde"], { quitarPrimera: true });
  assert.equal(ref.referencia, "azul");
  assert.deepEqual(ref.codificar("azul"), [0, 0]);
  assert.deepEqual(ref.codificar("verde"), [0, 1]);
});

test("regresión con una variable one-hot (categoría de referencia) no es colineal", () => {
  const cat = ["a", "b", "c", "a", "b", "c", "a", "b", "c"];
  const oh = ml.codificarOneHot(cat, { quitarPrimera: true });
  const X = cat.map((c, i) => [i, ...oh.codificar(c)]);
  const y = cat.map((c, i) => 1 + 2 * i + (c === "b" ? 10 : c === "c" ? -4 : 0));
  const m = ml.regresionLineal(X, y);
  cerca(m.pesos[1], 10); cerca(m.pesos[2], -4);
  // Con todas las categorías + intercepto el sistema es singular
  const oh2 = ml.codificarOneHot(cat);
  assert.throws(() => ml.regresionLineal(cat.map((c, i) => [i, ...oh2.codificar(c)]), y), /colineales/);
});

test("resumen de caja (boxplot)", () => {
  const c = ml.resumenCaja([1, 2, 3, 4, 5, 6, 7, 8, 100]);
  assert.equal(c.n, 9);
  cerca(c.q1, 3); cerca(c.mediana, 5); cerca(c.q3, 7);
  assert.deepEqual(c.atipicos, [100]);
  assert.equal(c.bigoteSup, 8);
  assert.equal(c.bigoteInf, 1);
  assert.equal(ml.resumenCaja([]), null);
});

test("valor p de Pearson coincide con tablas de la t de Student", () => {
  cerca(ml.pValorPearson(0.5, 20), 0.0247695588, 1e-8);
  cerca(ml.pValorPearson(0.3, 30), 0.1072459, 1e-6);
  cerca(ml.pValorPearson(-0.3, 30), 0.1072459, 1e-6); // bilateral: simétrico
  cerca(ml.pValorPearson(0, 50), 1);
  assert.equal(ml.pValorPearson(1, 10), 0);
  assert.ok(Number.isNaN(ml.pValorPearson(0.5, 2)));
  // Valor crítico: con n = 12 (gl = 10), |r| = 0,5760 da p ≈ 0,05
  cerca(ml.pValorPearson(0.5760, 12), 0.05, 2e-4);
});

test("k-means separa grupos evidentes", () => {
  const X = [[0, 0], [0.1, 0.2], [0.2, 0.1], [10, 10], [10.1, 9.9], [9.8, 10.2]];
  const m = ml.kmeans(X, 2);
  assert.equal(m.grupos[0], m.grupos[1]);
  assert.equal(m.grupos[3], m.grupos[4]);
  assert.notEqual(m.grupos[0], m.grupos[3]);
});

test("validación cruzada: particiones disjuntas que cubren todas las filas", () => {
  const f = ml.particionesK(23, 5);
  assert.equal(f.length, 5);
  const todas = f.flatMap((x) => x.prueba);
  assert.equal(todas.length, 23);
  assert.equal(new Set(todas).size, 23);
  f.forEach((x) => { assert.equal(x.entreno.length + x.prueba.length, 23); assert.ok(x.prueba.every((i) => !x.entreno.includes(i))); });
  assert.deepEqual(ml.particionesK(23, 5), f); // reproducible
  assert.throws(() => ml.particionesK(3, 5), /al menos 5/);
});

test("McNemar exacto", () => {
  // b = 10, c = 2: p = 2·P(X ≤ 2 | n = 12, 0,5) = 2·79/4096
  const A = [...Array(10).fill(true), ...Array(2).fill(false), true, false];
  const B = [...Array(10).fill(false), ...Array(2).fill(true), true, false];
  const r = ml.mcnemar(A, B);
  assert.equal(r.b, 10); assert.equal(r.c, 2);
  cerca(r.p, (2 * 79) / 4096, 1e-9);
  assert.equal(ml.mcnemar([true, false], [true, false]).p, 1);
  cerca(ml.mcnemar([true, false], [false, true]).p, 1); // b = c
});

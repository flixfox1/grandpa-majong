// 给 people.test.mjs 打包用：人物代码和 three 要用同一份
export * as THREE from 'three';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
export { BY_CHEEK, ON_TABLE, Person, SIDEWAYS, TOSS } from '../src/three/person.js';

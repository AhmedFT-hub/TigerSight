#!/usr/bin/env node
/**
 * Generate a simple low-poly truck GLB model for use with deck.gl ScenegraphLayer.
 * The truck faces +Z direction, centered at origin, with Y-up.
 * Two boxes: cargo body (rear) + cab (front, slightly taller).
 * White/neutral material so ScenegraphLayer getColor can tint it.
 */
const fs = require('fs')
const path = require('path')

function createBox(cx, cy, cz, w, h, d) {
  const hw = w / 2, hh = h / 2, hd = d / 2
  const positions = []
  const normals = []
  const indices = []
  let base = 0

  const faces = [
    // [axis, sign, u, v, normal]
    { n: [0, 0, 1],  corners: [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]] },   // front +Z
    { n: [0, 0,-1],  corners: [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]] }, // back -Z
    { n: [0, 1, 0],  corners: [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]] },     // top +Y
    { n: [0,-1, 0],  corners: [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]] }, // bottom -Y
    { n: [1, 0, 0],  corners: [[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]] },     // right +X
    { n: [-1, 0, 0], corners: [[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]] }, // left -X
  ]

  for (const face of faces) {
    for (const c of face.corners) {
      positions.push(cx + c[0] * hw, cy + c[1] * hh, cz + c[2] * hd)
      normals.push(face.n[0], face.n[1], face.n[2])
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
    base += 4
  }

  return { positions, normals, indices, vertexCount: base }
}

// Build truck geometry
// Cargo body: wide, low, long — rear part
const cargo = createBox(0, 0.4, -0.6, 1.0, 0.7, 1.6)
// Cab: slightly narrower, taller — front part
const cab = createBox(0, 0.5, 0.65, 0.85, 0.9, 0.55)
// Bumper: thin plate at front
const bumper = createBox(0, 0.15, 0.98, 1.0, 0.15, 0.08)
// Undercarriage: connects cab to cargo
const chassis = createBox(0, 0.05, -0.1, 0.9, 0.1, 2.2)

const parts = [cargo, cab, bumper, chassis]
const allPositions = []
const allNormals = []
const allIndices = []
let indexOffset = 0

for (const part of parts) {
  allPositions.push(...part.positions)
  allNormals.push(...part.normals)
  for (const idx of part.indices) {
    allIndices.push(idx + indexOffset)
  }
  indexOffset += part.vertexCount
}

// Create binary buffer
const posBuffer = Buffer.from(new Float32Array(allPositions).buffer)
const normBuffer = Buffer.from(new Float32Array(allNormals).buffer)
const idxBuffer = Buffer.from(new Uint16Array(allIndices).buffer)

// Pad idx buffer to 4-byte boundary
const idxPadded = idxBuffer.length % 4 !== 0
  ? Buffer.concat([idxBuffer, Buffer.alloc(4 - (idxBuffer.length % 4))])
  : idxBuffer

const binData = Buffer.concat([idxPadded, posBuffer, normBuffer])

// Build glTF JSON
const totalVertices = indexOffset
const totalIndices = allIndices.length

const gltf = {
  asset: { version: '2.0', generator: 'truck-gen' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{
    primitives: [{
      attributes: { POSITION: 1, NORMAL: 2 },
      indices: 0,
      material: 0,
    }],
  }],
  materials: [{
    pbrMetallicRoughness: {
      baseColorFactor: [0.85, 0.85, 0.85, 1.0],
      metallicFactor: 0.1,
      roughnessFactor: 0.7,
    },
  }],
  accessors: [
    // 0: indices
    {
      bufferView: 0,
      componentType: 5123, // UNSIGNED_SHORT
      count: totalIndices,
      type: 'SCALAR',
      max: [totalVertices - 1],
      min: [0],
    },
    // 1: positions
    {
      bufferView: 1,
      componentType: 5126, // FLOAT
      count: totalVertices,
      type: 'VEC3',
      max: computeMax(allPositions, 3),
      min: computeMin(allPositions, 3),
    },
    // 2: normals
    {
      bufferView: 2,
      componentType: 5126, // FLOAT
      count: totalVertices,
      type: 'VEC3',
      max: [1, 1, 1],
      min: [-1, -1, -1],
    },
  ],
  bufferViews: [
    // 0: indices
    { buffer: 0, byteOffset: 0, byteLength: idxPadded.length, target: 34963 },
    // 1: positions
    { buffer: 0, byteOffset: idxPadded.length, byteLength: posBuffer.length, target: 34962 },
    // 2: normals
    { buffer: 0, byteOffset: idxPadded.length + posBuffer.length, byteLength: normBuffer.length, target: 34962 },
  ],
  buffers: [{ byteLength: binData.length }],
}

function computeMax(arr, stride) {
  const result = new Array(stride).fill(-Infinity)
  for (let i = 0; i < arr.length; i++) {
    result[i % stride] = Math.max(result[i % stride], arr[i])
  }
  return result
}

function computeMin(arr, stride) {
  const result = new Array(stride).fill(Infinity)
  for (let i = 0; i < arr.length; i++) {
    result[i % stride] = Math.min(result[i % stride], arr[i])
  }
  return result
}

// Encode JSON
let jsonStr = JSON.stringify(gltf)
// Pad to 4-byte boundary with spaces
while (jsonStr.length % 4 !== 0) jsonStr += ' '
const jsonBuf = Buffer.from(jsonStr, 'utf8')

// Build GLB
const GLB_MAGIC = 0x46546C67
const GLB_VERSION = 2
const JSON_CHUNK_TYPE = 0x4E4F534A
const BIN_CHUNK_TYPE = 0x004E4942

const headerLen = 12
const jsonChunkLen = 8 + jsonBuf.length
const binChunkLen = 8 + binData.length
const totalLen = headerLen + jsonChunkLen + binChunkLen

const glb = Buffer.alloc(totalLen)
let offset = 0

// Header
glb.writeUInt32LE(GLB_MAGIC, offset); offset += 4
glb.writeUInt32LE(GLB_VERSION, offset); offset += 4
glb.writeUInt32LE(totalLen, offset); offset += 4

// JSON chunk
glb.writeUInt32LE(jsonBuf.length, offset); offset += 4
glb.writeUInt32LE(JSON_CHUNK_TYPE, offset); offset += 4
jsonBuf.copy(glb, offset); offset += jsonBuf.length

// Binary chunk
glb.writeUInt32LE(binData.length, offset); offset += 4
glb.writeUInt32LE(BIN_CHUNK_TYPE, offset); offset += 4
binData.copy(glb, offset); offset += binData.length

// Write file
const outPath = path.join(__dirname, '..', 'public', 'truck.glb')
fs.writeFileSync(outPath, glb)
console.log(`Wrote ${glb.length} bytes to ${outPath}`)
console.log(`  ${totalVertices} vertices, ${totalIndices} indices`)

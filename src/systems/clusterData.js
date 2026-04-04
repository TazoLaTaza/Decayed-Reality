// Stores relationships for multi-block cluster "chunks"
// Key: childEntityId (string)
// Value: { leader: Entity, leaderId?: string, offset: {x, y, z} }
export const clusterHierarchy = new Map();
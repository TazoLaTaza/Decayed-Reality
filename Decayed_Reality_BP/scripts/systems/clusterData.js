// Stores relationships for cluster chunks
// Key: childEntityId (string)
// Value: { leaderId: string, offset: {x, y, z} }
export const clusterHierarchy = new Map();

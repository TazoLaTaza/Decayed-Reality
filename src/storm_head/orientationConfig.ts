export const STORM_TILT_PIVOT=[0,8,4] as const;
export const STORM_TILT_DEFAULTS={enabled:false,maxRoll:10,maxPitch:4,turnGain:4,accelerationGain:100,minSpeed:.015,referenceSpeed:.2,targetHalfLife:12,responseHalfLife:10,maxAngularVelocity:.18,maxAngularAcceleration:.025,teleportDistance:12};
export const STORM_TILT_RANGES={max_roll:[0,30],max_pitch:[0,20],turn_gain:[0,10],acceleration_gain:[0,200],min_speed:[.001,.1],reference_speed:[.01,2],target_half_life:[1,100],response_half_life:[1,100],max_angular_velocity:[.01,.5],max_angular_acceleration:[.001,.1],teleport_distance:[2,64]} as const;
export type TiltConfig=typeof STORM_TILT_DEFAULTS&{manual?:{pitch:number;roll:number}};

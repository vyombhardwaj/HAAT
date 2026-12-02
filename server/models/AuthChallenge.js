import mongoose from 'mongoose';

const authChallengeSchema = new mongoose.Schema({
  email: { type: String, required: true, lowercase: true, index: true },
  purpose: { type: String, enum: ['login', 'admin-login', 'password-reset'], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

authChallengeSchema.index({ email: 1, purpose: 1 }, { unique: true });

export default mongoose.model('AuthChallenge', authChallengeSchema);

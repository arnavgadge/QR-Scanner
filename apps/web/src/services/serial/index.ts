export { verifyAndRegisterSerial } from './serialVerificationService';
export { getSerial } from './serialRepository';
export type {
  DuplicateSerialResult,
  InvalidSerialResult,
  NewSerialResult,
  UnknownPatternResult,
  VerificationErrorResult,
  VerificationResult,
  VerifyInput,
} from './serialVerification';

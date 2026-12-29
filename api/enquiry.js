// Vercel function for the public contact form.
import { handleEnquiry } from '../lib/server/enquiry-handler.js';

export const POST = handleEnquiry;
export const GET = handleEnquiry;

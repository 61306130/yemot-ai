// שלוחת "חיפוש בגוגל": אותו מנגנון של בוטי (הקלטה, תמלול, סינון, מגבלה יומית),
// אבל כל שאלה הולכת ישר לחיפוש באינטרנט (Vertex עם חיפוש גוגל), עם הודעות משלה.
import { handleBot } from '../yemot/route.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = (request) => handleBot(request, { mode: 'search' });
export const POST = (request) => handleBot(request, { mode: 'search' });

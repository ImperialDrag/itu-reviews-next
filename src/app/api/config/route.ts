import { api, json } from "../../../lib/http";
import { allowedDomain, REPORT_REASONS, SEMESTERS } from "../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async () => json({ semesters: SEMESTERS, domain: allowedDomain(), reasons: REPORT_REASONS }));

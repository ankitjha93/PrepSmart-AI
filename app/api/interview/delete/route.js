import { NextResponse } from 'next/server';
import postgres from 'postgres';
import { getApiAuthSession } from '@/utils/supabase/apiAuth';

export async function POST(request) {
  try {
    const session = await getApiAuthSession();
    if (!session.authenticated) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { mockId } = await request.json();

    if (!mockId || typeof mockId !== 'string') {
      return NextResponse.json({ error: 'Missing mockId' }, { status: 400 });
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 });
    }

    const sql = postgres(databaseUrl, { prepare: false });

    try {
      // Verify ownership before deleting any records
      const existing = await sql`
        SELECT "id", "mockId", "createdBy"
        FROM "mockInterview"
        WHERE "mockId" = ${mockId}
        LIMIT 1;
      `;

      if (existing.length === 0) {
        await sql.end();
        return NextResponse.json({ error: 'Interview not found' }, { status: 404 });
      }

      const ownerEmail = existing[0].createdBy;
      if (session.email && ownerEmail !== session.email) {
        await sql.end();
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      if (!session.email && !session.isDemo) {
        await sql.end();
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }

      // 1. Delete associated answers scoped to this interview
      await sql`DELETE FROM "userAnswer" WHERE "mockId" = ${mockId};`;

      // 2. Delete mock interview record
      const deleted = session.email
        ? await sql`DELETE FROM "mockInterview" WHERE "mockId" = ${mockId} AND "createdBy" = ${session.email} RETURNING "id", "mockId";`
        : await sql`DELETE FROM "mockInterview" WHERE "mockId" = ${mockId} RETURNING "id", "mockId";`;

      await sql.end();

      return NextResponse.json({
        success: true,
        deleted: deleted.length > 0,
        mockId,
      });
    } catch (dbErr) {
      await sql.end();
      console.error('Database delete error:', dbErr);
      return NextResponse.json({ error: 'Failed to delete interview' }, { status: 500 });
    }
  } catch (err) {
    console.error('API delete error:', err);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardAdmin } from '@/lib/auth/admin-route'
import { loadAcademyPaymentData } from '@/lib/admin/academy-payments-server'

export async function GET(request: NextRequest) {
  try {
    const denied = await guardAdmin(request)
    if (denied) return denied

    // Get date ranges
    const now = new Date()
    const todayStart = new Date(now.setHours(0, 0, 0, 0))
    const weekStart = new Date(now.setDate(now.getDate() - 7))
    const monthStart = new Date(now.setDate(now.getDate() - 30))
    const lastMonthStart = new Date(now.setDate(now.getDate() - 60))

    // Parallel queries for better performance
    const [
      totalUsers,
      totalPSM,
      totalAdmins,
      activeMatches,
      sessionsToday,
      sessionsThisWeek,
      sessionsThisMonth,
      totalPayments,
      paymentLogs,
      publishedCourses,
      totalEnrollments,
      unreadMessages,
      usersLastMonth,
      matchesLastMonth,
      academyPayments,
    ] = await Promise.all([
      prisma.user.count({ where: { role: 'usuario', deletedAt: null } }),
      prisma.user.count({ where: { role: 'psm', deletedAt: null } }),
      prisma.user.count({ where: { role: 'admin', deletedAt: null } }),
      prisma.match.count({ where: { status: 'active' } }),
      prisma.session.count({
        where: {
          createdAt: { gte: todayStart }
        }
      }),
      prisma.session.count({
        where: {
          createdAt: { gte: weekStart }
        }
      }),
      prisma.session.count({
        where: {
          createdAt: { gte: monthStart }
        }
      }),
      prisma.paymentLog.count(),
      prisma.paymentLog.findMany({
        select: {
          amount: true,
          currency: true
        }
      }),
      prisma.course.count({ where: { isPublished: true } }),
      prisma.enrollment.count(),
      prisma.contactMessage.count(),
      prisma.user.count({
        where: {
          role: 'usuario',
          deletedAt: null,
          createdAt: {
            gte: lastMonthStart,
            lt: monthStart
          }
        }
      }),
      prisma.match.count({
        where: {
          createdAt: {
            gte: lastMonthStart,
            lt: monthStart
          }
        }
      }),
      loadAcademyPaymentData(),
    ])

    // Calculate revenue (sum of all payments)
    const totalRevenue = paymentLogs.reduce((sum, log) => {
      try {
        const amount = parseFloat(log.amount) || 0
        return sum + amount
      } catch {
        return sum
      }
    }, 0)

    // Academy KPI uses the same deduplicated rows as /admin/pagos.
    const academySummary = academyPayments.summary

    // Calculate growth percentages
    const usersThisMonth = await prisma.user.count({
      where: {
        role: 'usuario',
        deletedAt: null,
        createdAt: { gte: monthStart }
      }
    })

    const matchesThisMonth = await prisma.match.count({
      where: {
        createdAt: { gte: monthStart }
      }
    })

    const usersGrowth = usersLastMonth > 0
      ? Math.round(((usersThisMonth - usersLastMonth) / usersLastMonth) * 100)
      : usersThisMonth > 0 ? 100 : 0

    const matchesGrowth = matchesLastMonth > 0
      ? Math.round(((matchesThisMonth - matchesLastMonth) / matchesLastMonth) * 100)
      : matchesThisMonth > 0 ? 100 : 0

    // Format revenue
    const formattedRevenue = new Intl.NumberFormat('es-ES', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(totalRevenue)

    return NextResponse.json({
      totalUsers,
      totalPSM,
      totalAdmins,
      activeMatches,
      sessionsToday,
      sessionsThisWeek,
      sessionsThisMonth,
      totalPayments,
      totalRevenue: formattedRevenue,
      publishedCourses,
      totalEnrollments,
      unreadMessages,
      usersGrowth,
      matchesGrowth,
      academyPaidBuyers: academySummary.paidBuyers,
      academyPaidEnrollments: academySummary.paidEnrollments,
      academyRevenue: academySummary.revenue,
    })
  } catch (error) {
    console.error('Error fetching admin stats:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}


-- Front desk officers: they handle bookings and patient questions, but do not edit schedules or staff.
ALTER TYPE "StaffRole" ADD VALUE 'front_desk';

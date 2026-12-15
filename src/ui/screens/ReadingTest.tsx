import { Navigate, useParams } from 'react-router-dom'
import { parseGrade } from '../grade'
import { GradeTest } from '../TestSession'

export default function ReadingTest() {
  const grade = parseGrade(useParams().grade)
  if (!grade) return <Navigate to="/test" replace />
  return <GradeTest grade={grade} type="read" />
}

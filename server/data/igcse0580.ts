/* Auto-generated from the 0580 syllabus (2025-2027) and the imported papers. */

export interface SyllabusSubtopic { code: string; title: string; extended?: boolean }
export interface SyllabusTopic { n: number; title: string; subtopics: SyllabusSubtopic[] }
export interface CoursePaper { id: string; year: number; session: string; paper: string }

export const IGCSE0580_CATEGORY = {
  "name": "IGCSE",
  "slug": "igcse",
  "description": "Cambridge IGCSE courses.",
  "icon": "i-lucide-graduation-cap",
  "sortOrder": 10
}

export const IGCSE0580_COURSE = {
  "title": "IGCSE 0580 · Mathematics",
  "slug": "igcse-0580",
  "excerpt": "Cambridge IGCSE Mathematics (0580): the full syllabus as a course — illustrated lessons, past-paper practice and instant marking.",
  "icon": "i-lucide-calculator"
}

export const IGCSE0580_TOPICS: SyllabusTopic[] = [
  {
    "n": 1,
    "title": "Number",
    "subtopics": [
      {
        "code": "C1.1",
        "title": "Types of number",
        "extended": false
      },
      {
        "code": "C1.2",
        "title": "Sets",
        "extended": false
      },
      {
        "code": "C1.3",
        "title": "Powers and roots",
        "extended": false
      },
      {
        "code": "C1.4",
        "title": "Fractions, decimals and percentages",
        "extended": false
      },
      {
        "code": "C1.5",
        "title": "Ordering",
        "extended": false
      },
      {
        "code": "C1.6",
        "title": "The four operations",
        "extended": false
      },
      {
        "code": "C1.7",
        "title": "Indices I",
        "extended": false
      },
      {
        "code": "C1.8",
        "title": "Standard form",
        "extended": false
      },
      {
        "code": "C1.9",
        "title": "Estimation",
        "extended": false
      },
      {
        "code": "C1.10",
        "title": "Limits of accuracy",
        "extended": false
      },
      {
        "code": "C1.11",
        "title": "Ratio and proportion",
        "extended": false
      },
      {
        "code": "C1.12",
        "title": "Rates",
        "extended": false
      },
      {
        "code": "C1.13",
        "title": "Percentages",
        "extended": false
      },
      {
        "code": "C1.14",
        "title": "Using a calculator",
        "extended": false
      },
      {
        "code": "C1.15",
        "title": "Time",
        "extended": false
      },
      {
        "code": "C1.16",
        "title": "Money",
        "extended": false
      },
      {
        "code": "E1.17",
        "title": "Exponential growth and decay",
        "extended": true
      },
      {
        "code": "E1.18",
        "title": "Surds",
        "extended": true
      }
    ]
  },
  {
    "n": 2,
    "title": "Algebra and graphs",
    "subtopics": [
      {
        "code": "C2.1",
        "title": "Introduction to algebra",
        "extended": false
      },
      {
        "code": "C2.2",
        "title": "Algebraic manipulation",
        "extended": false
      },
      {
        "code": "E2.3",
        "title": "Algebraic fractions",
        "extended": true
      },
      {
        "code": "C2.4",
        "title": "Indices II",
        "extended": false
      },
      {
        "code": "C2.5",
        "title": "Equations",
        "extended": false
      },
      {
        "code": "C2.6",
        "title": "Inequalities",
        "extended": false
      },
      {
        "code": "C2.7",
        "title": "Sequences",
        "extended": false
      },
      {
        "code": "E2.8",
        "title": "Proportion",
        "extended": true
      },
      {
        "code": "C2.9",
        "title": "Graphs in practical situations",
        "extended": false
      },
      {
        "code": "C2.10",
        "title": "Graphs of functions",
        "extended": false
      },
      {
        "code": "C2.11",
        "title": "Sketching curves",
        "extended": false
      },
      {
        "code": "E2.12",
        "title": "Differentiation",
        "extended": true
      },
      {
        "code": "E2.13",
        "title": "Functions",
        "extended": true
      }
    ]
  },
  {
    "n": 3,
    "title": "Coordinate geometry",
    "subtopics": [
      {
        "code": "C3.1",
        "title": "Coordinates",
        "extended": false
      },
      {
        "code": "C3.2",
        "title": "Drawing linear graphs",
        "extended": false
      },
      {
        "code": "C3.3",
        "title": "Gradient of linear graphs",
        "extended": false
      },
      {
        "code": "E3.4",
        "title": "Length and midpoint",
        "extended": true
      },
      {
        "code": "C3.5",
        "title": "Equations of linear graphs",
        "extended": false
      },
      {
        "code": "C3.6",
        "title": "Parallel lines",
        "extended": false
      },
      {
        "code": "E3.7",
        "title": "Perpendicular lines",
        "extended": true
      }
    ]
  },
  {
    "n": 4,
    "title": "Geometry",
    "subtopics": [
      {
        "code": "C4.1",
        "title": "Geometrical terms",
        "extended": false
      },
      {
        "code": "C4.2",
        "title": "Geometrical constructions",
        "extended": false
      },
      {
        "code": "C4.3",
        "title": "Scale drawings",
        "extended": false
      },
      {
        "code": "C4.4",
        "title": "Similarity",
        "extended": false
      },
      {
        "code": "C4.5",
        "title": "Symmetry",
        "extended": false
      },
      {
        "code": "C4.6",
        "title": "Angles",
        "extended": false
      },
      {
        "code": "C4.7",
        "title": "Circle theorems",
        "extended": false
      },
      {
        "code": "E4.7",
        "title": "Circle theorems I",
        "extended": true
      },
      {
        "code": "E4.8",
        "title": "Circle theorems II",
        "extended": true
      }
    ]
  },
  {
    "n": 5,
    "title": "Mensuration",
    "subtopics": [
      {
        "code": "C5.1",
        "title": "Units of measure",
        "extended": false
      },
      {
        "code": "C5.2",
        "title": "Area and perimeter",
        "extended": false
      },
      {
        "code": "C5.3",
        "title": "Circles, arcs and sectors",
        "extended": false
      },
      {
        "code": "C5.4",
        "title": "Surface area and volume",
        "extended": false
      },
      {
        "code": "C5.5",
        "title": "Compound shapes and parts of shapes",
        "extended": false
      }
    ]
  },
  {
    "n": 6,
    "title": "Trigonometry",
    "subtopics": [
      {
        "code": "C6.1",
        "title": "Pythagoras’ theorem",
        "extended": false
      },
      {
        "code": "E6.2",
        "title": "Right-angled triangles",
        "extended": true
      },
      {
        "code": "E6.3",
        "title": "Exact trigonometric values",
        "extended": true
      },
      {
        "code": "E6.4",
        "title": "Trigonometric functions",
        "extended": true
      },
      {
        "code": "E6.5",
        "title": "Non-right-angled triangles",
        "extended": true
      },
      {
        "code": "E6.6",
        "title": "\u0007Pythagoras’ theorem and trigonometry",
        "extended": true
      }
    ]
  },
  {
    "n": 7,
    "title": "Transformations and vectors",
    "subtopics": [
      {
        "code": "C7.1",
        "title": "Transformations",
        "extended": false
      },
      {
        "code": "E7.2",
        "title": "Vectors in two dimensions",
        "extended": true
      },
      {
        "code": "E7.3",
        "title": "Magnitude of a vector",
        "extended": true
      },
      {
        "code": "E7.4",
        "title": "Vector geometry",
        "extended": true
      }
    ]
  },
  {
    "n": 8,
    "title": "Probability",
    "subtopics": [
      {
        "code": "C8.1",
        "title": "Introduction to probability",
        "extended": false
      },
      {
        "code": "C8.2",
        "title": "Relative and expected frequencies",
        "extended": false
      },
      {
        "code": "C8.3",
        "title": "Probability of combined events",
        "extended": false
      },
      {
        "code": "E8.4",
        "title": "Conditional probability",
        "extended": true
      }
    ]
  },
  {
    "n": 9,
    "title": "Statistics",
    "subtopics": [
      {
        "code": "C9.1",
        "title": "Classifying statistical data",
        "extended": false
      },
      {
        "code": "C9.2",
        "title": "Interpreting statistical data",
        "extended": false
      },
      {
        "code": "C9.3",
        "title": "Averages and range",
        "extended": false
      },
      {
        "code": "E9.3",
        "title": "Averages and measures of spread",
        "extended": true
      },
      {
        "code": "C9.4",
        "title": "Statistical charts and diagrams",
        "extended": false
      },
      {
        "code": "C9.5",
        "title": "Scatter diagrams",
        "extended": false
      },
      {
        "code": "E9.6",
        "title": "Cumulative frequency diagrams",
        "extended": true
      },
      {
        "code": "E9.7",
        "title": "Histograms",
        "extended": true
      }
    ]
  }
]

export const IGCSE0580_PAPERS: CoursePaper[] = [
  {
    "id": "0580_m24_42",
    "year": 2024,
    "session": "March",
    "paper": "42"
  },
  {
    "id": "0580_m25_12",
    "year": 2025,
    "session": "March",
    "paper": "12"
  },
  {
    "id": "0580_m25_22",
    "year": 2025,
    "session": "March",
    "paper": "22"
  },
  {
    "id": "0580_m25_32",
    "year": 2025,
    "session": "March",
    "paper": "32"
  },
  {
    "id": "0580_m25_42",
    "year": 2025,
    "session": "March",
    "paper": "42"
  },
  {
    "id": "0580_m26_12",
    "year": 2026,
    "session": "March",
    "paper": "12"
  },
  {
    "id": "0580_m26_22",
    "year": 2026,
    "session": "March",
    "paper": "22"
  },
  {
    "id": "0580_m26_32",
    "year": 2026,
    "session": "March",
    "paper": "32"
  },
  {
    "id": "0580_m26_42",
    "year": 2026,
    "session": "March",
    "paper": "42"
  },
  {
    "id": "0580_s20_41",
    "year": 2020,
    "session": "June",
    "paper": "41"
  },
  {
    "id": "0580_s20_42",
    "year": 2020,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s20_43",
    "year": 2020,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_s21_41",
    "year": 2021,
    "session": "June",
    "paper": "41"
  },
  {
    "id": "0580_s21_42",
    "year": 2021,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s21_43",
    "year": 2021,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_s22_41",
    "year": 2022,
    "session": "June",
    "paper": "41"
  },
  {
    "id": "0580_s22_42",
    "year": 2022,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s22_43",
    "year": 2022,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_s23_41",
    "year": 2023,
    "session": "June",
    "paper": "41"
  },
  {
    "id": "0580_s23_42",
    "year": 2023,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s23_43",
    "year": 2023,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_s24_42",
    "year": 2024,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s24_43",
    "year": 2024,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_s25_11",
    "year": 2025,
    "session": "June",
    "paper": "11"
  },
  {
    "id": "0580_s25_12",
    "year": 2025,
    "session": "June",
    "paper": "12"
  },
  {
    "id": "0580_s25_13",
    "year": 2025,
    "session": "June",
    "paper": "13"
  },
  {
    "id": "0580_s25_21",
    "year": 2025,
    "session": "June",
    "paper": "21"
  },
  {
    "id": "0580_s25_22",
    "year": 2025,
    "session": "June",
    "paper": "22"
  },
  {
    "id": "0580_s25_23",
    "year": 2025,
    "session": "June",
    "paper": "23"
  },
  {
    "id": "0580_s25_31",
    "year": 2025,
    "session": "June",
    "paper": "31"
  },
  {
    "id": "0580_s25_32",
    "year": 2025,
    "session": "June",
    "paper": "32"
  },
  {
    "id": "0580_s25_33",
    "year": 2025,
    "session": "June",
    "paper": "33"
  },
  {
    "id": "0580_s25_41",
    "year": 2025,
    "session": "June",
    "paper": "41"
  },
  {
    "id": "0580_s25_42",
    "year": 2025,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s25_43",
    "year": 2025,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_s26_11",
    "year": 2026,
    "session": "June",
    "paper": "11"
  },
  {
    "id": "0580_s26_12",
    "year": 2026,
    "session": "June",
    "paper": "12"
  },
  {
    "id": "0580_s26_13",
    "year": 2026,
    "session": "June",
    "paper": "13"
  },
  {
    "id": "0580_s26_21",
    "year": 2026,
    "session": "June",
    "paper": "21"
  },
  {
    "id": "0580_s26_22",
    "year": 2026,
    "session": "June",
    "paper": "22"
  },
  {
    "id": "0580_s26_23",
    "year": 2026,
    "session": "June",
    "paper": "23"
  },
  {
    "id": "0580_s26_31",
    "year": 2026,
    "session": "June",
    "paper": "31"
  },
  {
    "id": "0580_s26_32",
    "year": 2026,
    "session": "June",
    "paper": "32"
  },
  {
    "id": "0580_s26_33",
    "year": 2026,
    "session": "June",
    "paper": "33"
  },
  {
    "id": "0580_s26_42",
    "year": 2026,
    "session": "June",
    "paper": "42"
  },
  {
    "id": "0580_s26_43",
    "year": 2026,
    "session": "June",
    "paper": "43"
  },
  {
    "id": "0580_w23_41",
    "year": 2023,
    "session": "November",
    "paper": "41"
  },
  {
    "id": "0580_w23_42",
    "year": 2023,
    "session": "November",
    "paper": "42"
  },
  {
    "id": "0580_w23_43",
    "year": 2023,
    "session": "November",
    "paper": "43"
  },
  {
    "id": "0580_w24_41",
    "year": 2024,
    "session": "November",
    "paper": "41"
  },
  {
    "id": "0580_w24_42",
    "year": 2024,
    "session": "November",
    "paper": "42"
  },
  {
    "id": "0580_w24_43",
    "year": 2024,
    "session": "November",
    "paper": "43"
  },
  {
    "id": "0580_w25_11",
    "year": 2025,
    "session": "November",
    "paper": "11"
  },
  {
    "id": "0580_w25_12",
    "year": 2025,
    "session": "November",
    "paper": "12"
  },
  {
    "id": "0580_w25_13",
    "year": 2025,
    "session": "November",
    "paper": "13"
  },
  {
    "id": "0580_w25_21",
    "year": 2025,
    "session": "November",
    "paper": "21"
  },
  {
    "id": "0580_w25_22",
    "year": 2025,
    "session": "November",
    "paper": "22"
  },
  {
    "id": "0580_w25_23",
    "year": 2025,
    "session": "November",
    "paper": "23"
  },
  {
    "id": "0580_w25_31",
    "year": 2025,
    "session": "November",
    "paper": "31"
  },
  {
    "id": "0580_w25_32",
    "year": 2025,
    "session": "November",
    "paper": "32"
  },
  {
    "id": "0580_w25_33",
    "year": 2025,
    "session": "November",
    "paper": "33"
  },
  {
    "id": "0580_w25_41",
    "year": 2025,
    "session": "November",
    "paper": "41"
  },
  {
    "id": "0580_w25_42",
    "year": 2025,
    "session": "November",
    "paper": "42"
  },
  {
    "id": "0580_w25_43",
    "year": 2025,
    "session": "November",
    "paper": "43"
  }
]

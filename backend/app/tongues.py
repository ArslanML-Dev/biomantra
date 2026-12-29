"""The languages Bio Mantra speaks. English and Hindi are written by hand; the rest are translated by Gemini.

The same list is in frontend/src/tongue.ts.
"""
from typing import Literal

Lang = Literal["en", "hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "or", "ml", "pa"]
Extra = Literal["bn", "mr", "te", "ta", "gu", "ur", "kn", "or", "ml", "pa"]
NAMES = {"en": "English", "hi": "Hindi (Devanagari)", "bn": "Bengali (Bengali script)", "mr": "Marathi (Devanagari)",
         "te": "Telugu (Telugu script)", "ta": "Tamil (Tamil script)", "gu": "Gujarati (Gujarati script)",
         "ur": "Urdu (Urdu script)", "kn": "Kannada (Kannada script)", "or": "Odia (Odia script)",
         "ml": "Malayalam (Malayalam script)", "pa": "Punjabi (Gurmukhi)"}
# The letters each extra language is written in, to check that an answer really is in that language.
LETTERS = {"bn": "\u0980-\u09ff", "mr": "\u0900-\u097f", "te": "\u0c00-\u0c7f", "ta": "\u0b80-\u0bff", "gu": "\u0a80-\u0aff",
           "ur": "\u0600-\u06ff", "kn": "\u0c80-\u0cff", "or": "\u0b00-\u0b7f", "ml": "\u0d00-\u0d7f", "pa": "\u0a00-\u0a7f"}

import unittest
from providers import seller_feedback

class SellerFeedbackTests(unittest.TestCase):
    def test_numeric_fields_only(self):
        self.assertEqual(seller_feedback({"seller":{"username":"private-id","feedbackPercentage":"99.7","feedbackScore":123}}),{"percentage":99.7,"score":123})
    def test_invalid_or_missing(self):
        self.assertIsNone(seller_feedback({}))
        self.assertIsNone(seller_feedback({"seller":{"feedbackPercentage":"101","feedbackScore":True}}))
        self.assertIsNone(seller_feedback({"seller":{"feedbackPercentage":"NaN"}}))
        self.assertEqual(seller_feedback({"seller":{"feedbackScore":-2}}),{"percentage":None,"score":-2})

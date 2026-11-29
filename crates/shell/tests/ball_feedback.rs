use visrecall_shell::ball::BallFeedback;

#[test]
fn feedback_roundtrips_through_the_payload() {
    for feedback in [
        BallFeedback::Busy { progress: None },
        BallFeedback::Busy { progress: Some(0) },
        BallFeedback::Busy { progress: Some(99) },
        BallFeedback::Success,
        BallFeedback::Failure,
    ] {
        assert_eq!(BallFeedback::unpack(feedback.pack()), feedback);
    }
}

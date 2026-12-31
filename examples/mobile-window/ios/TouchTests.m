// The hand on the phone: touches and types at the example, which run.sh has
// started, as a user would. simctl injects neither, and XCTest's UI tests do.
// What the application was told of it, run.sh reads in what it printed.

#import <XCTest/XCTest.h>

@interface TouchTests : XCTestCase
@end

@implementation TouchTests

- (void)testTouchTypeAndPutAway {
    self.continueAfterFailure = NO;
    XCUIApplication *application = [[XCUIApplication alloc] initWithBundleIdentifier:@"dev.sable.mobilewindow"];
    [application activate];
    XCTAssertTrue([application waitForState:XCUIApplicationStateRunningForeground timeout:60]);
    XCUICoordinate *corner = [application coordinateWithNormalizedOffset:CGVectorMake(0, 0)];

    // The first touch turns text input on.
    [[corner coordinateWithOffset:CGVectorMake(160, 300)] tap];
    XCUIElement *letter = application.keyboards.keys[@"a"];
    XCTAssertTrue([letter waitForExistenceWithTimeout:60], @"no keyboard came up");
    // There before it has slid in, and until then a touch on it is lost.
    [NSThread sleepForTimeInterval:3];

    // The first keyboard of a new simulator has an introduction to typing by
    // sliding over its keys, which takes every touch until it is put away.
    XCUIElement *introduced = application.buttons[@"Continue"];
    if (introduced.exists) {
        [introduced tap];
    }

    XCTNSPredicateExpectation *uncovered = [[XCTNSPredicateExpectation alloc] initWithPredicate:[NSPredicate predicateWithFormat:@"hittable == YES"] object:letter];
    XCTAssertEqual([XCTWaiter waitForExpectations:@[uncovered] timeout:60], XCTWaiterResultCompleted, @"something covers the keyboard: %@", application.debugDescription);
    [letter tap];
    [application.keyboards.keys[@"delete"] tap];
    [[corner coordinateWithOffset:CGVectorMake(100, 250)] pressForDuration:0.1 thenDragToCoordinate:[corner coordinateWithOffset:CGVectorMake(200, 250)]];

    // A key of a keyboard plugged in.
    [application typeKey:@"b" modifierFlags:XCUIKeyModifierShift];

    // The key it copies at.
    [application typeKey:@"c" modifierFlags:XCUIKeyModifierNone];

    // A message box, which the application asks for at that key.
    [application typeKey:@"q" modifierFlags:XCUIKeyModifierNone];
    XCUIElement *yes = application.alerts.buttons[@"Yes"];
    XCTAssertTrue([yes waitForExistenceWithTimeout:60], @"no message box came up");
    [yes tap];

    // The system's file picker, put away with nothing picked.
    XCTNSPredicateExpectation *answered = [[XCTNSPredicateExpectation alloc] initWithPredicate:[NSPredicate predicateWithFormat:@"exists == NO"] object:yes];
    XCTAssertEqual([XCTWaiter waitForExpectations:@[answered] timeout:60], XCTWaiterResultCompleted, @"the message box stayed");
    [application typeKey:@"p" modifierFlags:XCUIKeyModifierNone];
    XCUIElement *cancel = application.buttons[@"Cancel"];
    XCTAssertTrue([cancel waitForExistenceWithTimeout:60], @"no file picker came up: %@", application.debugDescription);
    [cancel tap];
    XCTNSPredicateExpectation *gone = [[XCTNSPredicateExpectation alloc] initWithPredicate:[NSPredicate predicateWithFormat:@"exists == NO"] object:cancel];
    XCTAssertEqual([XCTWaiter waitForExpectations:@[gone] timeout:60], XCTWaiterResultCompleted, @"the file picker stayed");

    // Held on its side, with a small picture over the color, and back.
    [application typeKey:@"t" modifierFlags:XCUIKeyModifierNone];
    [NSThread sleepForTimeInterval:3];
    XCTAttachment *turned = [XCTAttachment attachmentWithScreenshot:application.screenshot];
    turned.lifetime = XCTAttachmentLifetimeKeepAlways;
    [self addAttachment:turned];
    [application typeKey:@"t" modifierFlags:XCUIKeyModifierNone];
    [NSThread sleepForTimeInterval:3];

    // Away and back.
    [XCUIDevice.sharedDevice pressButton:XCUIDeviceButtonHome];
    XCTAssertTrue([application waitForState:XCUIApplicationStateRunningBackgroundSuspended timeout:60] || application.state == XCUIApplicationStateRunningBackground);
    [application activate];
    XCTAssertTrue([application waitForState:XCUIApplicationStateRunningForeground timeout:60]);
}

@end
